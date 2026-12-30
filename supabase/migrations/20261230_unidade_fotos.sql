-- Fotos por unidade (número ISO 6346) — tabela + bucket privado
create table if not exists unidade_fotos (
  id         uuid primary key default gen_random_uuid(),
  numero     text not null check (numero ~ '^[A-Z]{3}[UJZ][0-9]{7}$'),
  armador    text not null default '',
  path       text not null unique,
  legenda    text not null default '',
  user_id    uuid default auth.uid() references auth.users(id),
  user_email text default (auth.jwt() ->> 'email'),
  created_at timestamptz not null default now()
);
create index if not exists unidade_fotos_numero_idx on unidade_fotos (numero, created_at desc);

-- Acesso: usuário aprovado que não seja operador, com o módulo Estoque (null = todos)
create or replace function public.tem_acesso_fotos() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from user_profiles
    where id = auth.uid() and approved = true
      and (role = 'admin' or (role <> 'operador' and (modulos is null or 'estoque' = any(modulos))))
  )
$$;

alter table unidade_fotos enable row level security;
drop policy if exists "fotos le"     on unidade_fotos;
drop policy if exists "fotos grava"  on unidade_fotos;
drop policy if exists "fotos apaga"  on unidade_fotos;
create policy "fotos le"    on unidade_fotos for select using (public.tem_acesso_fotos());
create policy "fotos grava" on unidade_fotos for insert with check (public.tem_acesso_fotos() and user_id = auth.uid());
create policy "fotos apaga" on unidade_fotos for delete using (public.tem_acesso_fotos() and (user_id = auth.uid()
  or exists (select 1 from user_profiles where id = auth.uid() and role = 'admin')));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('unidade-fotos', 'unidade-fotos', false, 10485760, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

drop policy if exists "unidade fotos le"    on storage.objects;
drop policy if exists "unidade fotos grava" on storage.objects;
drop policy if exists "unidade fotos apaga" on storage.objects;
create policy "unidade fotos le"    on storage.objects for select using (bucket_id = 'unidade-fotos' and public.tem_acesso_fotos());
create policy "unidade fotos grava" on storage.objects for insert with check (bucket_id = 'unidade-fotos' and public.tem_acesso_fotos());
create policy "unidade fotos apaga" on storage.objects for delete using (bucket_id = 'unidade-fotos' and public.tem_acesso_fotos());
