-- permite acompanhar a correção do número do container no inventário
drop policy if exists "fotos altera" on unidade_fotos;
create policy "fotos altera" on unidade_fotos for update using (public.tem_acesso_fotos()) with check (public.tem_acesso_fotos());
