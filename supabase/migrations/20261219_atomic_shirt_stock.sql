-- Las existencias y el historial se modifican juntos. No se reaplican movimientos anteriores.
begin;

create unique index shirt_references_project_name_key
  on public.shirt_references (project_id, lower(btrim(name)));
create unique index shirt_colors_project_name_key
  on public.shirt_colors (project_id, lower(btrim(name)));
create unique index shirt_variants_reference_size_color_key
  on public.shirt_variants (reference_id, upper(btrim(size)), color_id);

create function public.validate_shirt_variant_project()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.shirt_references r
    join public.shirt_colors c on c.project_id = r.project_id
    where r.id = new.reference_id and c.id = new.color_id
  ) then
    raise exception 'La referencia y el color deben pertenecer al mismo espacio de trabajo.';
  end if;
  return new;
end;
$$;

create trigger validate_shirt_variant_project
before insert or update of reference_id, color_id on public.shirt_variants
for each row execute function public.validate_shirt_variant_project();

-- Las filas previas también deben cumplir el aislamiento antes de activar la migración.
do $$
begin
  if exists (
    select 1 from public.shirt_variants v
    join public.shirt_references r on r.id = v.reference_id
    join public.shirt_colors c on c.id = v.color_id
    where r.project_id <> c.project_id
  ) then
    raise exception 'Hay variantes vinculadas a colores de otro espacio. Corrígelas antes de migrar.';
  end if;
end;
$$;

-- La API no puede mover registros entre espacios ni escribir stock o historial por separado.
revoke update on public.shirt_references, public.shirt_colors from public, anon, authenticated;
grant update (name, description) on public.shirt_references to authenticated;
grant update (name, hex_code) on public.shirt_colors to authenticated;
revoke insert, update on public.shirt_variants from public, anon, authenticated;
grant insert (reference_id, color_id, size) on public.shirt_variants to authenticated;
revoke insert, update, delete on public.shirt_movements from public, anon, authenticated;

create function public.apply_shirt_movements(p_project_id uuid, p_movements jsonb)
returns table(variant_id uuid, stock integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
  movement record;
  current_stock integer;
  next_stock bigint;
begin
  if auth.uid() is null or public.is_project_member(p_project_id) is not true then
    raise exception 'No tienes acceso a este espacio de trabajo.' using errcode = '42501';
  end if;

  if jsonb_typeof(p_movements) is distinct from 'array' then
    raise exception 'Debes indicar los movimientos que deseas registrar.';
  end if;
  if jsonb_array_length(p_movements) not between 1 and 1000 then
    raise exception 'Puedes registrar entre 1 y 1000 movimientos por operación.';
  end if;
  if exists (
    select 1 from jsonb_to_recordset(p_movements) as m(variant_id uuid)
    group by m.variant_id having count(*) > 1
  ) then
    raise exception 'Una variante no puede repetirse en la misma operación.';
  end if;

  -- Bloquear las filas siempre en el mismo orden para serializar operaciones concurrentes.
  for movement in
    select * from jsonb_to_recordset(p_movements)
      as m(variant_id uuid, type text, quantity integer, reason text)
    order by m.variant_id
  loop
    if movement.type is null or movement.type not in ('entry', 'exit', 'adjustment')
      or movement.quantity is null or movement.quantity = 0
      or (movement.type = 'entry' and movement.quantity < 0)
      or (movement.type = 'exit' and movement.quantity > 0) then
      raise exception 'El tipo o la cantidad del movimiento no son válidos.';
    end if;

    select v.stock into current_stock
    from public.shirt_variants v
    join public.shirt_references r on r.id = v.reference_id
    join public.shirt_colors c on c.id = v.color_id
    where v.id = movement.variant_id and r.project_id = p_project_id and c.project_id = p_project_id
    for update of v;
    if not found then
      raise exception 'La variante no pertenece a este espacio de trabajo o ya no existe.';
    end if;

    next_stock := current_stock::bigint + movement.quantity;
    if next_stock < 0 then
      raise exception 'Stock insuficiente para registrar el movimiento.';
    elsif next_stock > 2147483647 then
      raise exception 'El saldo supera el máximo permitido.';
    end if;

    update public.shirt_variants v
    set stock = next_stock::integer, updated_at = now()
    where v.id = movement.variant_id;

    insert into public.shirt_movements (variant_id, type, quantity, reason)
    values (movement.variant_id, movement.type, movement.quantity, nullif(btrim(movement.reason), ''));

    variant_id := movement.variant_id;
    stock := next_stock::integer;
    return next;
  end loop;
end;
$$;

revoke all on function public.apply_shirt_movements(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.apply_shirt_movements(uuid, jsonb) to authenticated;

commit;
