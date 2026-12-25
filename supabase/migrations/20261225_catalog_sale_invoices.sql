-- Facturas de catálogo: un SKU real por línea y una salida vinculada por SKU.
-- No se modifican salidas históricas: solo se vinculan las que crea esta RPC.
alter table public.inventory_movements
  add column if not exists sale_transaction_id uuid references public.financial_transactions(id) on delete cascade;

create unique index if not exists inventory_movements_sale_product_idx
  on public.inventory_movements (sale_transaction_id, product_id) where sale_transaction_id is not null;

-- Las salidas vinculadas y las líneas de factura se escriben juntas por la RPC.
drop policy if exists "members can create sale items" on public.sale_items;
drop policy if exists "admins can update sale items" on public.sale_items;
drop policy if exists "admins can delete sale items" on public.sale_items;

drop policy if exists "members can create inventory" on public.inventory_movements;
drop policy if exists "admins can update inventory" on public.inventory_movements;
drop policy if exists "admins can delete inventory" on public.inventory_movements;
create policy "members can create inventory" on public.inventory_movements
  for insert with check (sale_transaction_id is null and public.is_project_member(project_id));
create policy "admins can update inventory" on public.inventory_movements
  for update using (sale_transaction_id is null and public.is_project_admin(project_id))
  with check (sale_transaction_id is null and public.is_project_admin(project_id));
create policy "admins can delete inventory" on public.inventory_movements
  for delete using (sale_transaction_id is null and public.is_project_admin(project_id));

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
set search_path = ''
as $$
declare
  v_transaction public.financial_transactions;
  v_product public.products;
  v_movement public.inventory_movements;
  v_item jsonb;
  v_products uuid[] := '{}';
  v_product_id uuid;
  v_variant_color text;
  v_quantity numeric;
  v_unit_price numeric;
  v_subtotal numeric;
  v_available bigint;
  v_total_qty bigint := 0;
  v_lines integer;
  v_title text := 'Venta compuesta';
  v_movements jsonb := '[]'::jsonb;
begin
  if not public.is_project_member(target_project_id) then
    raise exception 'No tienes acceso a este proyecto.' using errcode = '42501';
  end if;
  if nullif(btrim(p_client), '') is null or nullif(btrim(p_category), '') is null
    or nullif(btrim(p_account), '') is null or p_transaction_date is null or not isfinite(p_transaction_date) then
    raise exception 'Completa el cliente, la categoría, la fecha y la cuenta de la venta.';
  end if;
  if p_amount is null or p_amount < 0 or round(p_amount, 2) >= 1000000000000 then
    raise exception 'El importe de la venta no es válido.';
  end if;
  if jsonb_typeof(p_items) is distinct from 'array' then
    raise exception 'La factura debe incluir al menos un producto.';
  end if;
  v_lines := jsonb_array_length(p_items);
  if v_lines = 0 then
    raise exception 'La factura debe incluir al menos un producto.';
  end if;

  for v_item in select value from jsonb_array_elements(p_items) loop
    if jsonb_typeof(v_item) <> 'object'
      or jsonb_typeof(v_item->'product_id') is distinct from 'string'
      or jsonb_typeof(v_item->'quantity') is distinct from 'number'
      or jsonb_typeof(v_item->'unit_price') is distinct from 'number'
      or jsonb_typeof(v_item->'subtotal') is distinct from 'number'
      or coalesce(jsonb_typeof(v_item->'variant_color'), 'null') not in ('null', 'string') then
      raise exception 'Cada línea debe indicar un producto, una cantidad, un precio y un subtotal válidos.';
    end if;
    if btrim(v_item->>'product_id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      raise exception 'Cada producto debe tener un identificador válido.';
    end if;
    v_product_id := btrim(v_item->>'product_id')::uuid;
    if v_product_id = any(v_products) then
      raise exception 'El producto % está repetido en la factura.', v_product_id;
    end if;
    v_products := array_append(v_products, v_product_id);

    v_quantity := (v_item->>'quantity')::numeric;
    v_unit_price := round((v_item->>'unit_price')::numeric, 2);
    v_subtotal := (v_item->>'subtotal')::numeric;
    if v_quantity <= 0 or v_quantity > 2147483647 or trunc(v_quantity) <> v_quantity then
      raise exception 'La cantidad debe ser un entero positivo.';
    end if;
    if v_unit_price <= 0 or v_unit_price >= 1000000000000 or v_subtotal < 0
      or round(v_subtotal, 2) >= 1000000000000 or round(v_subtotal, 2) <> v_quantity * v_unit_price then
      raise exception 'El precio o subtotal del producto % no es válido.', v_product_id;
    end if;
    v_total_qty := v_total_qty + v_quantity::integer;
    if v_total_qty > 2147483647 then
      raise exception 'La cantidad total de la factura es demasiado grande.';
    end if;
  end loop;

  -- Bloquea primero las referencias y luego las variantes, en un orden común
  -- para las ventas concurrentes y compatible con la edición del catálogo.
  perform p.id from public.products p
  where p.project_id = target_project_id and p.parent_product_id is null
    and p.id in (
      select coalesce(i.parent_product_id, i.id) from public.products i
      where i.project_id = target_project_id and i.id = any(v_products)
    )
  order by p.id for update of p;
  perform p.id from public.products p
  where p.project_id = target_project_id and p.parent_product_id is not null and p.id = any(v_products)
  order by p.id for update of p;

  for v_product_id in select unnest(v_products) loop
    select * into v_product from public.products p
    where p.id = v_product_id and p.project_id = target_project_id and p.active;
    if not found then
      raise exception 'El producto % no está activo o no pertenece a este proyecto.', v_product_id;
    end if;
    if exists (select 1 from public.products p
               where p.parent_product_id = v_product_id and p.project_id = target_project_id and p.active) then
      raise exception 'Elige una variante de % en lugar de la referencia principal.', v_product.name;
    end if;
    if v_product.parent_product_id is not null and not exists (
      select 1 from public.products p
      where p.id = v_product.parent_product_id and p.project_id = target_project_id
        and p.active and p.parent_product_id is null
    ) then
      raise exception 'La referencia principal de % no está activa o no pertenece a este proyecto.', v_product.name;
    end if;
    if v_lines = 1 then
      v_title := v_product.name;
    end if;
  end loop;

  insert into public.financial_transactions(
    project_id, product_id, title, client, quantity, category,
    transaction_type, account, amount, transaction_date
  ) values (
    target_project_id, case when v_lines = 1 then v_products[1] end,
    v_title, btrim(p_client), v_total_qty::integer, btrim(p_category),
    'income', btrim(p_account), p_amount, p_transaction_date
  ) returning * into v_transaction;

  for v_item in select value from jsonb_array_elements(p_items) loop
    v_product_id := btrim(v_item->>'product_id')::uuid;
    v_quantity := (v_item->>'quantity')::numeric;
    select p.variant_color into v_variant_color from public.products p where p.id = v_product_id;

    -- El color de la factura procede del SKU real, nunca de texto arbitrario.
    if nullif(btrim(v_item->>'variant_color'), '') is not null
      and btrim(v_item->>'variant_color') is distinct from btrim(v_variant_color) then
      raise exception 'El color indicado no corresponde al producto %.', v_product_id;
    end if;

    select coalesce(sum(case movement_type when 'entry' then quantity else -quantity end), 0)
    into v_available from public.inventory_movements
    where project_id = target_project_id and product_id = v_product_id;
    if v_available < v_quantity then
      raise exception 'Stock insuficiente para el producto %. Disponible: % unidades.', v_product_id, v_available;
    end if;

    insert into public.inventory_movements(
      project_id, product_id, movement_type, quantity, movement_date, sale_transaction_id
    ) values (
      target_project_id, v_product_id, 'exit', v_quantity::integer, p_transaction_date, v_transaction.id
    ) returning * into v_movement;
    insert into public.sale_items(project_id, transaction_id, product_id, variant_color, quantity, unit_price, subtotal)
    values (target_project_id, v_transaction.id, v_product_id, v_variant_color, v_quantity::integer,
            (v_item->>'unit_price')::numeric, (v_item->>'subtotal')::numeric);

    v_movements := v_movements || jsonb_build_array(jsonb_build_object(
      'id', v_movement.id, 'productId', v_movement.product_id,
      'quantity', v_movement.quantity, 'date', v_movement.movement_date
    ));
  end loop;

  return jsonb_build_object(
    'id', v_transaction.id, 'title', v_transaction.title, 'client', v_transaction.client,
    'productId', v_transaction.product_id, 'quantity', v_transaction.quantity,
    'category', v_transaction.category, 'date', v_transaction.transaction_date,
    'amount', v_transaction.amount, 'account', v_transaction.account,
    'saleType', case when v_lines = 1 then 'individual' else 'compound' end,
    'movements', v_movements
  );
end;
$$;

create or replace function public.delete_sale_transaction(target_transaction_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_transaction public.financial_transactions;
begin
  select * into v_transaction from public.financial_transactions where id = target_transaction_id for update;
  if not found then raise exception 'Operación no encontrada.'; end if;
  if not public.is_project_member(v_transaction.project_id) then
    raise exception 'No tienes acceso a este proyecto.' using errcode = '42501';
  end if;
  if v_transaction.transaction_type <> 'income' then raise exception 'Esta operación no es una venta.'; end if;

  -- Las ventas legacy individuales tienen un puntero fiable. Las históricas
  -- sin vínculo no se pueden asociar a una salida por fecha, SKU ni cantidad.
  if v_transaction.inventory_movement_id is not null then
    delete from public.inventory_movements
    where id = v_transaction.inventory_movement_id and project_id = v_transaction.project_id
      and movement_type = 'exit' and sale_transaction_id is null;
  end if;
  -- Las facturas nuevas eliminan por FK tanto sus líneas como sus salidas exactas.
  delete from public.financial_transactions where id = v_transaction.id;
end;
$$;

create or replace function public.get_sale_items(target_transaction_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_project_id uuid;
begin
  select project_id into v_project_id from public.financial_transactions where id = target_transaction_id;
  if not found then raise exception 'Operación no encontrada.'; end if;
  if not public.is_project_member(v_project_id) then
    raise exception 'No tienes acceso a este proyecto.' using errcode = '42501';
  end if;

  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', i.id, 'productId', i.product_id, 'variantColor', i.variant_color,
      'quantity', i.quantity, 'unitPrice', i.unit_price, 'subtotal', i.subtotal
    ) order by i.created_at, i.id), '[]'::jsonb)
    from public.sale_items i
    where i.transaction_id = target_transaction_id and i.project_id = v_project_id
  );
end;
$$;

revoke all on function public.create_compound_sale_transaction(uuid,text,text,date,numeric,text,jsonb) from public;
grant execute on function public.create_compound_sale_transaction(uuid,text,text,date,numeric,text,jsonb) to authenticated;
revoke all on function public.delete_sale_transaction(uuid) from public;
grant execute on function public.delete_sale_transaction(uuid) to authenticated;
revoke all on function public.get_sale_items(uuid) from public;
grant execute on function public.get_sale_items(uuid) to authenticated;
