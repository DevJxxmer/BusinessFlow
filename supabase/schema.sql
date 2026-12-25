create extension if not exists "pgcrypto";

create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  owner_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.project_members (
  project_id uuid not null references public.projects(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'admin', 'member')),
  primary key (project_id, user_id)
);

create or replace function public.handle_new_user_project()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  new_project_id uuid;
  project_name text;
begin
  project_name := coalesce(nullif(new.raw_user_meta_data->>'business_name', ''), 'Mi negocio');
  insert into public.projects (name, owner_id)
  values (project_name, new.id)
  returning id into new_project_id;

  insert into public.project_members (project_id, user_id, role)
  values (new_project_id, new.id, 'owner');

  return new;
end;
$$;

drop trigger if exists on_auth_user_created_project on auth.users;
create trigger on_auth_user_created_project
  after insert on auth.users
  for each row execute procedure public.handle_new_user_project();

create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  code text not null,
  name text not null,
  sale_price numeric(14, 2) not null check (sale_price > 0),
  active boolean not null default true,
  parent_product_id uuid references public.products(id) on delete cascade,
  variant_color text,
  variant_position integer,
  check (
    (parent_product_id is null and variant_color is null and variant_position is null)
    or (parent_product_id is not null and variant_color is not null and variant_position is not null)
  ),
  created_at timestamptz not null default now()
);

-- Las variantes de color son referencias hijas de un producto principal: comparten
-- el proyecto, tienen UUID propio (para conservar la FK de inventory_movements y el
-- historial de movimientos) y un código SKU derivado del padre (p. ej. M1.1).
alter table if exists public.products
  add column if not exists parent_product_id uuid references public.products(id) on delete cascade,
  add column if not exists variant_color text,
  add column if not exists variant_position integer;

create index if not exists products_variants_by_parent_idx
  on public.products (parent_product_id, variant_position) where parent_product_id is not null;

-- La unicidad del código solo aplica a productos activos:
-- un producto eliminado (soft delete con active = false) libera su código.
create unique index if not exists products_active_code_unique
  on public.products (project_id, code) where active;

create table if not exists public.inventory_movements (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete restrict,
  movement_type text not null check (movement_type in ('entry', 'exit')),
  quantity integer not null check (quantity > 0),
  movement_date date not null default current_date,
  created_at timestamptz not null default now()
);

create table if not exists public.financial_transactions (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  title text not null,
  client text not null,
  quantity integer not null check (quantity > 0),
  category text not null,
  transaction_type text not null check (transaction_type in ('income', 'expense')),
  account text not null,
  amount numeric(14, 2) not null check (amount >= 0),
  transaction_date date not null default current_date,
  created_at timestamptz not null default now()
);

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

create table if not exists public.agenda_events (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  title text not null,
  client text not null,
  event_type text not null check (event_type in ('reunion', 'tarea', 'recordatorio')),
  event_date date not null,
  event_time time not null,
  duration text not null,
  location text not null,
  status text not null default 'pendiente' check (status in ('confirmada', 'pendiente')),
  created_at timestamptz not null default now()
);

create table if not exists public.user_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  settings jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.projects enable row level security;
alter table public.project_members enable row level security;
alter table public.products enable row level security;
alter table public.inventory_movements enable row level security;
alter table public.financial_transactions enable row level security;
alter table public.agenda_events enable row level security;
alter table public.user_settings enable row level security;

drop policy if exists "users can read own settings" on public.user_settings;
drop policy if exists "users can insert own settings" on public.user_settings;
drop policy if exists "users can update own settings" on public.user_settings;
drop policy if exists "users can delete own settings" on public.user_settings;

create policy "users can read own settings" on public.user_settings for select using (user_id = auth.uid());
create policy "users can insert own settings" on public.user_settings for insert with check (user_id = auth.uid());
create policy "users can update own settings" on public.user_settings for update using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "users can delete own settings" on public.user_settings for delete using (user_id = auth.uid());

create or replace function public.is_project_member(target_project_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.project_members
    where project_id = target_project_id and user_id = auth.uid()
  );
$$;

create or replace function public.is_project_admin(target_project_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.project_members
    where project_id = target_project_id and user_id = auth.uid() and role in ('owner','admin')
  );
$$;

drop policy if exists "members can read sale items" on public.sale_items;
create policy "members can read sale items" on public.sale_items for select using (public.is_project_member(project_id));

drop policy if exists "members can read projects" on public.projects;
drop policy if exists "owners can create projects" on public.projects;
drop policy if exists "owners can update projects" on public.projects;
drop policy if exists "owners can delete projects" on public.projects;
drop policy if exists "users can add themselves to projects" on public.project_members;
drop policy if exists "members can read memberships" on public.project_members;
drop policy if exists "members can read products" on public.products;
drop policy if exists "members can create products" on public.products;
drop policy if exists "admins can update products" on public.products;
drop policy if exists "admins can delete products" on public.products;
drop policy if exists "members can read inventory" on public.inventory_movements;
drop policy if exists "members can create inventory" on public.inventory_movements;
drop policy if exists "admins can update inventory" on public.inventory_movements;
drop policy if exists "admins can delete inventory" on public.inventory_movements;
drop policy if exists "members can read finance" on public.financial_transactions;
drop policy if exists "members can create finance" on public.financial_transactions;
drop policy if exists "admins can update finance" on public.financial_transactions;
drop policy if exists "admins can delete finance" on public.financial_transactions;
drop policy if exists "members can read agenda" on public.agenda_events;
drop policy if exists "members can create agenda" on public.agenda_events;
drop policy if exists "admins can update agenda" on public.agenda_events;
drop policy if exists "admins can delete agenda" on public.agenda_events;

create policy "members can read projects" on public.projects for select using (public.is_project_member(id) or owner_id = auth.uid());
create policy "owners can create projects" on public.projects for insert with check (owner_id = auth.uid());
create policy "owners can update projects" on public.projects for update using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy "owners can delete projects" on public.projects for delete using (owner_id = auth.uid());
create policy "users can add themselves to projects" on public.project_members for insert with check (user_id = auth.uid());
create policy "members can read memberships" on public.project_members for select using (user_id = auth.uid() or public.is_project_member(project_id));
create policy "members can read products" on public.products for select using (public.is_project_member(project_id));
create policy "members can create products" on public.products for insert with check (public.is_project_member(project_id));
create policy "admins can update products" on public.products for update using (public.is_project_admin(project_id)) with check (public.is_project_admin(project_id));
create policy "admins can delete products" on public.products for delete using (public.is_project_admin(project_id));
create policy "members can read inventory" on public.inventory_movements for select using (public.is_project_member(project_id));
create policy "members can create inventory" on public.inventory_movements for insert with check (public.is_project_member(project_id));
create policy "admins can update inventory" on public.inventory_movements for update using (public.is_project_admin(project_id)) with check (public.is_project_admin(project_id));
create policy "admins can delete inventory" on public.inventory_movements for delete using (public.is_project_admin(project_id));
create policy "members can read finance" on public.financial_transactions for select using (public.is_project_member(project_id));
create policy "members can create finance" on public.financial_transactions for insert with check (public.is_project_member(project_id));
create policy "admins can update finance" on public.financial_transactions for update using (public.is_project_admin(project_id)) with check (public.is_project_admin(project_id));
create policy "admins can delete finance" on public.financial_transactions for delete using (public.is_project_admin(project_id));
create policy "members can read agenda" on public.agenda_events for select using (public.is_project_member(project_id));
create policy "members can create agenda" on public.agenda_events for insert with check (public.is_project_member(project_id));
create policy "admins can update agenda" on public.agenda_events for update using (public.is_project_admin(project_id)) with check (public.is_project_admin(project_id));
create policy "admins can delete agenda" on public.agenda_events for delete using (public.is_project_admin(project_id));

-- Allow project owners/admins to manage memberships (add/remove others)
drop policy if exists "admins can manage memberships" on public.project_members;
create policy "admins can manage memberships" on public.project_members for all using (public.is_project_admin(project_id)) with check (public.is_project_admin(project_id));

-- Link an income sale to its inventory exit so deleting or reversing a sale is atomic.
alter table public.financial_transactions
  add column if not exists inventory_movement_id uuid references public.inventory_movements(id) on delete set null;

create or replace function public.create_sale_transaction(
  target_project_id uuid,
  p_title text,
  p_client text,
  p_product_id uuid,
  p_quantity integer,
  p_category text,
  p_transaction_date date,
  p_amount numeric,
  p_account text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_available integer;
  v_movement public.inventory_movements;
  v_transaction public.financial_transactions;
begin
  if not public.is_project_member(target_project_id) then
    raise exception 'No tienes acceso a este proyecto';
  end if;
  if p_quantity <= 0 then raise exception 'La cantidad debe ser mayor que cero'; end if;
  if p_amount < 0 then raise exception 'El importe no puede ser negativo'; end if;

  select coalesce((select sum(quantity) from public.inventory_movements where project_id = target_project_id and product_id = p_product_id and movement_type = 'entry'), 0)
       - coalesce((select sum(quantity) from public.inventory_movements where project_id = target_project_id and product_id = p_product_id and movement_type = 'exit'), 0)
  into v_available;

  if v_available < p_quantity then raise exception 'Stock insuficiente. Disponible: % unidades.', v_available; end if;

  insert into public.inventory_movements(project_id, product_id, movement_type, quantity, movement_date)
  values (target_project_id, p_product_id, 'exit', p_quantity, p_transaction_date)
  returning * into v_movement;

  begin
    insert into public.financial_transactions(
      project_id, product_id, title, client, quantity, category,
      transaction_type, account, amount, transaction_date, inventory_movement_id
    ) values (
      target_project_id, p_product_id, p_title, p_client, p_quantity, p_category,
      'income', p_account, p_amount, p_transaction_date, v_movement.id
    ) returning * into v_transaction;
  exception when others then
    delete from public.inventory_movements where id = v_movement.id;
    raise;
  end;

  return jsonb_build_object(
    'transaction', jsonb_build_object(
      'id', v_transaction.id, 'title', v_transaction.title, 'client', v_transaction.client,
      'productId', v_transaction.product_id, 'quantity', v_transaction.quantity,
      'category', v_transaction.category, 'date', v_transaction.transaction_date,
      'amount', v_transaction.amount, 'account', v_transaction.account
    ),
    'movement', jsonb_build_object(
      'id', v_movement.id, 'productId', v_movement.product_id,
      'quantity', v_movement.quantity, 'date', v_movement.movement_date
    )
  );
end;
$$;

revoke all on function public.create_sale_transaction(uuid,text,text,uuid,integer,text,date,numeric,text) from public;
grant execute on function public.create_sale_transaction(uuid,text,text,uuid,integer,text,date,numeric,text) to authenticated;

create or replace function public.migrate_local_data(target_project_id uuid, p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_product jsonb;
  v_entry jsonb;
  v_exit jsonb;
  v_transaction jsonb;
  v_event jsonb;
  v_local_product_id text;
  v_product_id uuid;
  v_created_products integer := 0;
  v_created_entries integer := 0;
  v_created_exits integer := 0;
  v_created_transactions integer := 0;
  v_created_events integer := 0;
begin
  if not public.is_project_member(target_project_id) then raise exception 'No tienes acceso a este proyecto'; end if;

  for v_product in select * from jsonb_array_elements(coalesce(p_payload->'products', '[]'::jsonb)) loop
    select id into v_product_id
    from public.products
    where project_id = target_project_id
      and parent_product_id is null
      and lower(code) = lower(trim(v_product->>'sku'))
    limit 1;

    if v_product_id is null then
      insert into public.products(project_id, code, name, sale_price)
      values (target_project_id, trim(v_product->>'sku'), trim(v_product->>'name'), greatest((v_product->>'price')::numeric, 0.01))
      returning id into v_product_id;
      v_created_products := v_created_products + 1;
    else
      update public.products set name = trim(v_product->>'name'), sale_price = greatest((v_product->>'price')::numeric, 0.01), active = true where id = v_product_id;
    end if;

    v_local_product_id := v_product->>'id';
    if v_local_product_id is not null then
      create temporary table if not exists _businessflow_migration_map(local_id text primary key, remote_id uuid not null) on commit drop;
      insert into _businessflow_migration_map(local_id, remote_id) values(v_local_product_id, v_product_id)
      on conflict(local_id) do update set remote_id = excluded.remote_id;
    end if;
  end loop;

  for v_entry in select * from jsonb_array_elements(coalesce(p_payload->'entries', '[]'::jsonb)) loop
    select remote_id into v_product_id from _businessflow_migration_map where local_id = v_entry->>'productId' limit 1;
    if v_product_id is not null then
      insert into public.inventory_movements(project_id, product_id, movement_type, quantity, movement_date)
      values (target_project_id, v_product_id, 'entry', greatest((v_entry->>'quantity')::integer, 1), (v_entry->>'date')::date);
      v_created_entries := v_created_entries + 1;
    end if;
  end loop;

  for v_exit in select * from jsonb_array_elements(coalesce(p_payload->'exits', '[]'::jsonb)) loop
    select remote_id into v_product_id from _businessflow_migration_map where local_id = v_exit->>'productId' limit 1;
    if v_product_id is not null then
      insert into public.inventory_movements(project_id, product_id, movement_type, quantity, movement_date)
      values (target_project_id, v_product_id, 'exit', greatest((v_exit->>'quantity')::integer, 1), (v_exit->>'date')::date);
      v_created_exits := v_created_exits + 1;
    end if;
  end loop;

  for v_transaction in select * from jsonb_array_elements(coalesce(p_payload->'transactions', '[]'::jsonb)) loop
    v_local_product_id := v_transaction->>'productId';
    select remote_id into v_product_id from _businessflow_migration_map where local_id = v_local_product_id limit 1;
    insert into public.financial_transactions(
      project_id, product_id, title, client, quantity, category,
      transaction_type, account, amount, transaction_date
    ) values (
      target_project_id,
      case when v_transaction->>'type' = 'income' then v_product_id else null end,
      coalesce(nullif(trim(v_transaction->>'title'), ''), 'Operación importada'),
      coalesce(nullif(trim(v_transaction->>'client'), ''), 'Sin proveedor'),
      greatest((v_transaction->>'quantity')::integer, 1),
      coalesce(nullif(trim(v_transaction->>'category'), ''), 'Gastos'),
      (v_transaction->>'type')::text,
      coalesce(nullif(trim(v_transaction->>'account'), ''), 'Cuenta principal'),
      greatest((v_transaction->>'amount')::numeric, 0),
      (v_transaction->>'date')::date
    );
    v_created_transactions := v_created_transactions + 1;
  end loop;

  for v_event in select * from jsonb_array_elements(coalesce(p_payload->'agenda', '[]'::jsonb)) loop
    insert into public.agenda_events(project_id, title, client, event_type, event_date, event_time, duration, location, status)
    values (
      target_project_id, coalesce(trim(v_event->>'title'), 'Actividad importada'),
      coalesce(trim(v_event->>'client'), ''), coalesce(v_event->>'type', 'recordatorio'),
      (v_event->>'date')::date, (v_event->>'time')::time,
      coalesce(v_event->>'duration', '30 min'), coalesce(v_event->>'location', ''),
      coalesce(v_event->>'status', 'pendiente')
    );
    v_created_events := v_created_events + 1;
  end loop;

  return jsonb_build_object(
    'products', v_created_products, 'entries', v_created_entries,
    'exits', v_created_exits, 'transactions', v_created_transactions,
    'agenda', v_created_events
  );
end;
$$;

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

  -- Al editar, la referencia debe existir, pertenecer al proyecto y ser un producto principal.
  if p_product_id is not null then
    select id into v_parent_id
    from public.products
    where id = p_product_id and project_id = p_project_id and parent_product_id is null
    for update;
    if v_parent_id is null then
      raise exception 'La referencia no existe o no es un producto principal.';
    end if;
  end if;

  -- Upsert del producto principal.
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

  -- Se desactivan primero las variantes activas para evitar colisiones transitorias
  -- del índice parcial (project_id, code) while se renumeran los SKU (M1.1, M1.2…).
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
        -- Reutiliza la variante existente: conserva su UUID y el historial de movimientos.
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

  -- Soft delete: se conserva el UUID y, por tanto, el historial de movimientos.
  update public.products
  set active = false
  where (id = p_product_id or parent_product_id = p_product_id)
    and project_id = p_project_id;
end;
$$;

revoke all on function public.migrate_local_data(uuid,jsonb) from public;
grant execute on function public.migrate_local_data(uuid,jsonb) to authenticated;

revoke all on function public.save_catalog_product(uuid,uuid,text,text,numeric,jsonb) from public;
grant execute on function public.save_catalog_product(uuid,uuid,text,text,numeric,jsonb) to authenticated;

revoke all on function public.archive_catalog_product(uuid,uuid) from public;
grant execute on function public.archive_catalog_product(uuid,uuid) to authenticated;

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
