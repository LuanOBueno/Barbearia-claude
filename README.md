# Barbearia Elite

Site em preto e dourado com agendamento online (HTML, CSS e JS puros, Supabase, Vercel).

## Personalizar
- `config.js`: WhatsApp e endereço.
- Preços, durações, barbeiros e horários: tabelas `services`, `professionals` e `working_hours` no Supabase.
- Fotos: hoje são ilustrativas (Unsplash, https://unsplash.com/license). Troque pelas da barbearia.
  Se as fotos saírem de outro domínio, atualize o `img-src` em `vercel.json`.
- A oferta "corte por R$ 30" está no `index.html`; o agendamento usa o preço da tabela.

## Banco de dados
- Migrações em `supabase/migrations` (já aplicadas no projeto `barbearia-elite`).
- Dias fechados: cadastre no painel (`admin.html`). Já vêm 25/12/2026 e 01/01/2027.
- No plano gratuito o Supabase pausa projetos com pouco uso por 7 dias e não faz backup automático.

## Segurança
- Visitantes só leem serviços, barbeiros e horários. Agendam pela função `book_appointment`.
- Limites: 3 horários futuros por telefone, 5 por IP por hora, 30 no total por hora.
- A agenda (`admin.html`) exige login de um usuário com registro em `profiles`.
- As funções com privilégio ficam no esquema `private`; a API expõe só atalhos sem privilégio.
- No painel do Supabase: desative o cadastro de novos usuários em Authentication e use uma senha forte.
