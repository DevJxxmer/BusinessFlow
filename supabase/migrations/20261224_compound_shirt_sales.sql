-- Ingreso especial compuesto: varias variantes de camiseta en una sola operación.
--
-- Cada variante genera su propia fila en financial_transactions (shirt_variant_id es 1:1),
-- pero se registran dentro de una misma transacción de base de datos para que sea atómica:
-- si alguna variante falla (stock insuficiente, no pertenece al proyecto, etc.), ninguna se guarda.

create or replace function public.create_compound_shirt_sale_transaction(
  p_project_id uuid,
  p_client text,
  p_transaction_date date,
  p_account text,
  p_items jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item jsonb;
  v_variant_id uuid;
  v_quantity integer;
  v_amount numeric;
  v_sale public.financial_transactions;
  v_sales jsonb := '[]'::jsonb;
  v_reference_name text;
  v_size text;
  v_color_name text;
  v_title text;
begin
  if auth.uid() is null or public.is_project_member(p_project_id) is not true then
    raise exception 'No tienes acceso a este espacio de trabajo.' using errcode = '42501';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Debe incluir al menos una camiseta en la venta.';
  end if;

  if nullif(btrim(p_client), '') is null or p_transaction_date is null or nullif(btrim(p_account), '') is null then
    raise exception 'Completa el cliente, la fecha y la cuenta de la venta.';
  end if;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_variant_id := nullif(trim(v_item->>'variant_id'), '')::uuid;
    v_quantity := greatest((v_item->>'quantity')::integer, 1);
    v_amount := greatest(coalesce((v_item->>'amount')::numeric, 0), 0);

    if v_variant_id is null then
      raise exception 'Cada camiseta debe tener una variante válida.';
    end if;
    if v_quantity <= 0 then
      raise exception 'La cantidad debe ser mayor que cero.';
    end if;
    if v_amount <= 0 then
      raise exception 'El monto debe ser mayor que cero.';
    end if;

    -- Validar que la variante pertenezca al proyecto y obtener datos para el título.
    select r.name, v.size, c.name
    into v_reference_name, v_size, v_color_name
    from public.shirt_variants v
    join public.shirt_references r on r.id = v.reference_id
    join public.shirt_colors c on c.id = v.color_id
    where v.id = v_variant_id and r.project_id = p_project_id and c.project_id = p_project_id;

    if not found then
      raise exception 'La variante % no pertenece a este espacio de trabajo o ya no existe.', v_variant_id;
    end if;

    -- Descontar stock y registrar movimiento (usa la misma operación atómica que una venta individual).
    perform public.apply_shirt_movements(p_project_id, jsonb_build_array(jsonb_build_object(
      'variant_id', v_variant_id, 'type', 'exit', 'quantity', -v_quantity, 'reason', 'Venta especial: ' || v_reference_name || ' · ' || v_size || ' · ' || v_color_name || ' × ' || v_quantity
    )));

    v_title := format('%s · %s · %s × %s', v_reference_name, v_size, v_color_name, v_quantity);

    insert into public.financial_transactions (
      project_id, shirt_variant_id, title, client, quantity, category, transaction_type, account, amount, transaction_date
    ) values (
      p_project_id, v_variant_id, v_title, btrim(p_client), v_quantity, 'Ventas', 'income', btrim(p_account), v_amount, p_transaction_date
    ) returning * into v_sale;

    v_sales := v_sales || to_jsonb(v_sale);
  end loop;

  return jsonb_build_object('sales', v_sales, 'count', jsonb_array_length(v_sales));
end;
$$;

revoke all on function public.create_compound_shirt_sale_transaction(uuid,text,date,text,jsonb) from public, anon, authenticated;
grant execute on function public.create_compound_shirt_sale_transaction(uuid,text,date,text,jsonb) to authenticated;
