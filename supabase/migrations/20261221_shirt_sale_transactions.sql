-- Una venta de camisetas comparte los totales con los ingresos ordinarios,
-- pero su stock e historial pertenecen al inventario especial.
begin;

alter table public.financial_transactions
  add column shirt_variant_id uuid references public.shirt_variants(id) deferrable initially deferred,
  add constraint financial_transactions_shirt_sale_check check (
    shirt_variant_id is null or (
      transaction_type = 'income' and product_id is null and inventory_movement_id is null and amount > 0
    )
  );

create index financial_transactions_shirt_variant_idx
  on public.financial_transactions (shirt_variant_id) where shirt_variant_id is not null;

-- Las escrituras directas no pueden crear o modificar ventas ligadas al stock especial.
create policy "only RPC can insert shirt sales" on public.financial_transactions
  as restrictive for insert with check (shirt_variant_id is null);
create policy "shirt sales cannot be updated directly" on public.financial_transactions
  as restrictive for update using (shirt_variant_id is null) with check (shirt_variant_id is null);

create function public.create_shirt_sale_transaction(
  p_project_id uuid,
  p_variant_id uuid,
  p_client text,
  p_quantity integer,
  p_transaction_date date,
  p_amount numeric,
  p_account text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  sale_title text;
  sale public.financial_transactions;
begin
  if auth.uid() is null or public.is_project_member(p_project_id) is not true then
    raise exception 'No tienes acceso a este espacio de trabajo.' using errcode = '42501';
  end if;
  if p_quantity is null or p_quantity <= 0 then
    raise exception 'La cantidad debe ser mayor que cero.';
  end if;
  if p_amount is null or not (p_amount between 0.01 and 999999999999.99) or p_amount <> round(p_amount, 2) then
    raise exception 'Indica un monto positivo con hasta dos decimales y dentro del límite permitido.';
  end if;
  if nullif(btrim(p_client), '') is null or p_transaction_date is null or nullif(btrim(p_account), '') is null then
    raise exception 'Completa el cliente, la fecha y la cuenta de la venta.';
  end if;

  -- Usar exactamente la misma operación que una salida manual: valida el ámbito,
  -- bloquea la variante y registra el nuevo saldo y su movimiento juntos.
  select format('%s · %s · %s × %s', r.name, v.size, c.name, p_quantity)
  into sale_title
  from public.shirt_variants v
  join public.shirt_references r on r.id = v.reference_id
  join public.shirt_colors c on c.id = v.color_id
  where v.id = p_variant_id and r.project_id = p_project_id and c.project_id = p_project_id;
  if not found then
    raise exception 'La variante no pertenece a este espacio de trabajo o ya no existe.';
  end if;

  perform public.apply_shirt_movements(p_project_id, jsonb_build_array(jsonb_build_object(
    'variant_id', p_variant_id, 'type', 'exit', 'quantity', -p_quantity, 'reason', 'Venta: ' || sale_title
  )));

  insert into public.financial_transactions (
    project_id, shirt_variant_id, title, client, quantity, category, transaction_type, account, amount, transaction_date
  ) values (
    p_project_id, p_variant_id, sale_title, btrim(p_client), p_quantity, 'Ventas', 'income', btrim(p_account), p_amount, p_transaction_date
  ) returning * into sale;

  return to_jsonb(sale);
end;
$$;

revoke all on function public.create_shirt_sale_transaction(uuid, uuid, text, integer, date, numeric, text) from public, anon, authenticated;
grant execute on function public.create_shirt_sale_transaction(uuid, uuid, text, integer, date, numeric, text) to authenticated;

-- Se ejecuta una sola vez por fila eliminada, incluso si dos solicitudes intentan
-- anular la misma venta. Si falla la reposición, la eliminación también se revierte.
create function public.restore_deleted_shirt_sale()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Al eliminar el proyecto completo también se elimina el inventario: no hay saldo que reponer.
  if exists (select 1 from public.projects where id = old.project_id) then
    perform public.apply_shirt_movements(old.project_id, jsonb_build_array(jsonb_build_object(
      'variant_id', old.shirt_variant_id, 'type', 'entry', 'quantity', old.quantity, 'reason', 'Anulación de venta: ' || old.title
    )));
  end if;
  return old;
end;
$$;

revoke all on function public.restore_deleted_shirt_sale() from public, anon, authenticated;

create trigger restore_deleted_shirt_sale
  after delete on public.financial_transactions
  for each row when (old.shirt_variant_id is not null)
  execute function public.restore_deleted_shirt_sale();

commit;
