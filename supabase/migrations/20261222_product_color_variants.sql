-- Migración: variantes de color en el catálogo general de productos.
--
-- Las variantes son referencias hijas de public.products: comparten proyecto, tienen
-- UUID propio (conservan la FK de inventory_movements y el historial de movimientos)
-- y un SKU derivado del padre (p. ej. M1.1, M1.2). El soft delete conserva movimientos.

alter table if exists public.products
  add column if not exists parent_product_id uuid references public.products(id) on delete cascade,
  add column if not exists variant_color text,
  add column if not exists variant_position integer;

create index if not exists products_variants_by_parent_idx
  on public.products (parent_product_id, variant_position) where parent_product_id is not null;

create or replace function public.save_catalog_product(
  p_project_id uuid,
  p_product_id uuid,
  p_code text,
  p_name text,
  p_sale_price numeric,
  p_variants jsonb
)
returns setof public.products
language plpgsql
security definer
set search_path = public
as $$
declare
  v_parent_id uuid;
  v_rec public.products%rowtype;
  v_variant jsonb;
  v_id text;
  v_color text;
  v_price numeric;
  v_position integer := 0;
  v_sku text;
begin
  if not public.is_project_member(p_project_id) then
    raise exception 'No tienes acceso a este proyecto';
  end if;

  if p_product_id is not null then
    select id into v_parent_id
    from public.products
    where id = p_product_id and project_id = p_project_id and parent_product_id is null
    for update;
    if v_parent_id is null then
      raise exception 'La referencia no existe o no es un producto principal.';
    end if;
  end if;

  if v_parent_id is null then
    insert into public.products(project_id, code, name, sale_price, active, parent_product_id)
    values (p_project_id, p_code, p_name, greatest(p_sale_price, 0.01), true, null)
    returning * into v_rec;
  else
    update public.products
    set code = p_code, name = p_name, sale_price = greatest(p_sale_price, 0.01), active = true
    where id = v_parent_id
    returning * into v_rec;
  end if;

  update public.products
  set active = false
  where parent_product_id = v_rec.id and active;

  if p_variants is not null and jsonb_typeof(p_variants) = 'array' then
    for v_variant in select * from jsonb_array_elements(p_variants) loop
      v_id := nullif(trim(coalesce(v_variant->>'id', '')), '');
      v_color := trim(v_variant->>'color');
      v_price := greatest(coalesce((v_variant->>'price')::numeric, 0.01), 0.01);
      v_position := v_position + 1;
      v_sku := p_code || '.' || v_position;

      if v_id is not null and v_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
        update public.products
        set variant_color = v_color, sale_price = v_price,
            variant_position = v_position, code = v_sku, active = true
        where id = v_id::uuid and parent_product_id = v_rec.id;
      else
        insert into public.products(project_id, code, name, sale_price, active,
                                    parent_product_id, variant_color, variant_position)
        values (p_project_id, v_sku, p_name, v_price, true, v_rec.id, v_color, v_position);
      end if;
    end loop;
  end if;

  return query
  select * from public.products
  where (id = v_rec.id or parent_product_id = v_rec.id)
    and project_id = p_project_id and active
  order by case when parent_product_id is null then 0 else 1 end,
           variant_position nulls last, created_at;
end;
$$;

create or replace function public.archive_catalog_product(
  p_project_id uuid,
  p_product_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_exists boolean;
begin
  if not public.is_project_admin(p_project_id) then
    raise exception 'Solo un administrador puede eliminar este producto.';
  end if;

  select exists (
    select 1 from public.products
    where id = p_product_id and project_id = p_project_id and parent_product_id is null
    for update
  ) into v_exists;
  if not v_exists then
    raise exception 'La referencia no existe o no es un producto principal.';
  end if;

  update public.products
  set active = false
  where (id = p_product_id or parent_product_id = p_product_id)
    and project_id = p_project_id;
end;
$$;

revoke all on function public.save_catalog_product(uuid,uuid,text,text,numeric,jsonb) from public;
grant execute on function public.save_catalog_product(uuid,uuid,text,text,numeric,jsonb) to authenticated;

revoke all on function public.archive_catalog_product(uuid,uuid) from public;
grant execute on function public.archive_catalog_product(uuid,uuid) to authenticated;
