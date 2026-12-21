-- Migración: ventas compuestas en Finanzas.
--
-- Una venta compuesta es una única operación financiera (financial_transactions)
-- con múltiples productos asociados (sale_items). El tipo se determina
-- automáticamente por la cantidad de productos: 1 = individual, 2+ = compuesta.

create table if not exists public.sale_items (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  transaction_id uuid not null references public.financial_transactions(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  variant_color text,
  quantity integer not null check (quantity > 0),
  unit_price numeric(14, 2) not null check (unit_price > 0),
  subtotal numeric(14, 2) not null check (subtotal >= 0),
  created_at timestamptz not null default now()
);

create index if not exists sale_items_transaction_idx on public.sale_items(transaction_id);
create index if not exists sale_items_project_idx on public.sale_items(project_id);

alter table public.sale_items enable row level security;

do $$
begin
  if not exists (select 1 from pg_policies where tablename = 'sale_items' and schemaname = 'public' and policyname = 'members can read sale items') then
    create policy "members can read sale items" on public.sale_items
      for select using (public.is_project_member(project_id));
  end if;
end $$;

do $$
begin
  if not exists (select 1 from pg_policies where tablename = 'sale_items' and schemaname = 'public' and policyname = 'members can create sale items') then
    create policy "members can create sale items" on public.sale_items
      for insert with check (public.is_project_member(project_id));
  end if;
end $$;

do $$
begin
  if not exists (select 1 from pg_policies where tablename = 'sale_items' and schemaname = 'public' and policyname = 'admins can update sale items') then
    create policy "admins can update sale items" on public.sale_items
      for update using (public.is_project_admin(project_id))
      with check (public.is_project_admin(project_id));
  end if;
end $$;

do $$
begin
  if not exists (select 1 from pg_policies where tablename = 'sale_items' and schemaname = 'public' and policyname = 'admins can delete sale items') then
    create policy "admins can delete sale items" on public.sale_items
      for delete using (public.is_project_admin(project_id));
  end if;
end $$;

-- Crea una única operación financiera con múltiples productos (venta compuesta)
-- o una venta individual (un solo producto). Descuenta el stock de cada producto.
create or replace function public.create_compound_sale_transaction(
  target_project_id uuid,
  p_client text,
  p_category text,
  p_transaction_date date,
  p_amount numeric,
  p_account text,
  p_items jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_transaction public.financial_transactions;
  v_item jsonb;
  v_product_id uuid;
  v_variant_color text;
  v_quantity integer;
  v_unit_price numeric;
  v_subtotal numeric;
  v_available integer;
  v_total_qty integer := 0;
begin
  if not public.is_project_member(target_project_id) then
    raise exception 'No tienes acceso a este proyecto';
  end if;
  if p_amount < 0 then raise exception 'El importe no puede ser negativo'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Debe incluir al menos un producto en la venta.';
  end if;

  -- Total de unidades para la transacción padre
  select coalesce(sum((item->>'quantity')::integer), 0) into v_total_qty
  from jsonb_array_elements(p_items) as item;

  insert into public.financial_transactions(
    project_id, product_id, title, client, quantity, category,
    transaction_type, account, amount, transaction_date
  ) values (
    target_project_id, null, 'Venta compuesta', p_client, v_total_qty,
    p_category, 'income', p_account, p_amount, p_transaction_date
  ) returning * into v_transaction;

  -- Cada producto: validar stock, descontar movimiento, registrar item
  for v_item in select * from jsonb_array_elements(p_items) loop
    v_product_id := nullif(trim(v_item->>'product_id'), '')::uuid;
    v_variant_color := nullif(trim(v_item->>'variant_color'), '');
    v_quantity := (v_item->>'quantity')::integer;
    v_unit_price := (v_item->>'unit_price')::numeric;
    v_subtotal := (v_item->>'subtotal')::numeric;

    if v_product_id is null then
      raise exception 'Cada producto debe tener un identificador válido.';
    end if;
    if v_quantity <= 0 then
      raise exception 'La cantidad debe ser mayor que cero.';
    end if;

    select coalesce((select sum(quantity) from public.inventory_movements
                     where project_id = target_project_id and product_id = v_product_id and movement_type = 'entry'), 0)
         - coalesce((select sum(quantity) from public.inventory_movements
                     where project_id = target_project_id and product_id = v_product_id and movement_type = 'exit'), 0)
    into v_available;

    if v_available < v_quantity then
      raise exception 'Stock insuficiente para el producto %. Disponible: % unidades.', v_product_id, v_available;
    end if;

    insert into public.inventory_movements(project_id, product_id, movement_type, quantity, movement_date)
    values (target_project_id, v_product_id, 'exit', v_quantity, p_transaction_date);

    insert into public.sale_items(project_id, transaction_id, product_id, variant_color, quantity, unit_price, subtotal)
    values (target_project_id, v_transaction.id, v_product_id, v_variant_color, v_quantity, v_unit_price, v_subtotal);
  end loop;

  return jsonb_build_object(
    'id', v_transaction.id, 'title', v_transaction.title, 'client', v_transaction.client,
    'productId', v_transaction.product_id, 'quantity', v_transaction.quantity,
    'category', v_transaction.category, 'date', v_transaction.transaction_date,
    'amount', v_transaction.amount, 'account', v_transaction.account,
    'saleType', 'compound'
  );
end;
$$;

-- Recupera el detalle real de los productos de una operación (venta compuesta o individual).
create or replace function public.get_sale_items(target_transaction_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_project_id uuid;
begin
  select project_id into v_project_id
  from public.financial_transactions
  where id = target_transaction_id;

  if v_project_id is null then
    raise exception 'Operación no encontrada.';
  end if;
  if not public.is_project_member(v_project_id) then
    raise exception 'No tienes acceso a este proyecto.';
  end if;

  return (
    select coalesce(jsonb_agg(
      jsonb_build_object(
        'id', id,
        'productId', product_id,
        'variantColor', variant_color,
        'quantity', quantity,
        'unitPrice', unit_price,
        'subtotal', subtotal
      ) order by created_at, id
    ), '[]'::jsonb)
    from public.sale_items
    where transaction_id = target_transaction_id
  );
end;
$$;

revoke all on function public.create_compound_sale_transaction(uuid,text,text,date,numeric,text,jsonb) from public;
grant execute on function public.create_compound_sale_transaction(uuid,text,text,date,numeric,text,jsonb) to authenticated;

revoke all on function public.get_sale_items(uuid) from public;
grant execute on function public.get_sale_items(uuid) to authenticated;
