begin;

create table public.shirt_sizes (
  reference_id uuid not null references public.shirt_references(id) on delete cascade,
  name text not null check (name <> '' and name = upper(btrim(name))),
  position integer not null default 100,
  primary key (reference_id, name)
);

alter table public.shirt_sizes enable row level security;
create policy "members can manage shirt sizes" on public.shirt_sizes for all to authenticated
using (exists (
  select 1 from public.shirt_references r
  where r.id = reference_id and public.is_project_member(r.project_id)
)) with check (exists (
  select 1 from public.shirt_references r
  where r.id = reference_id and public.is_project_member(r.project_id)
));

revoke all on public.shirt_sizes from public, anon, authenticated;
grant select, delete on public.shirt_sizes to authenticated;
grant insert (reference_id, name), update (name) on public.shirt_sizes to authenticated;

insert into public.shirt_sizes (reference_id, name, position)
select r.id, s.name, s.position::integer from public.shirt_references r
cross join unnest(array['XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL']) with ordinality as s(name, position);

-- Conservar también las tallas con variantes de stock que ya existían.
insert into public.shirt_sizes (reference_id, name)
select distinct reference_id, upper(btrim(size)) from public.shirt_variants
on conflict (reference_id, name) do nothing;

update public.shirt_variants set size = upper(btrim(size)) where size <> upper(btrim(size));

alter table public.shirt_variants add constraint shirt_variants_size_fkey
  foreign key (reference_id, size) references public.shirt_sizes(reference_id, name)
  on update cascade;

create function public.seed_shirt_sizes()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.shirt_sizes (reference_id, name, position)
  select new.id, s.name, s.position::integer
  from unnest(array['XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL']) with ordinality as s(name, position);
  return new;
end;
$$;

revoke all on function public.seed_shirt_sizes() from public, anon, authenticated;
create trigger seed_shirt_sizes after insert on public.shirt_references
for each row execute function public.seed_shirt_sizes();

-- Validar los nuevos colores sin sobrescribir registros antiguos que necesiten corrección.
alter table public.shirt_colors add constraint shirt_colors_valid_format
  check (btrim(name) <> '' and hex_code ~ '^#[0-9A-Fa-f]{6}$') not valid;

commit;
