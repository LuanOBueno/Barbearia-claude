# Barbearia Elite

Site em preto e dourado com agendamento online (HTML, CSS e JS puros, Supabase, Vercel).

## Personalizar
- `config.js`: WhatsApp e endereço.
- Preços, durações, barbeiros e horários: tabelas `services`, `professionals` e `working_hours` no Supabase.
- Fotos: hoje são ilustrativas (Unsplash, https://unsplash.com/license). Troque pelas da barbearia.
  Se as fotos saírem de outro domínio, atualize o `img-src` em `vercel.json`.
- A oferta "corte por R$ 30" está no `index.html`; o agendamento usa o preço da tabela.

## Segurança
- Visitantes só leem serviços, barbeiros e horários. Agendam pela função `book_appointment`.
- Limites: 3 horários futuros por telefone, 5 por IP por hora, 30 no total por hora.
- A agenda (`admin.html`) exige login de um usuário com registro em `profiles`.
- Os avisos do Supabase sobre funções `SECURITY DEFINER` são esperados: `get_available_slots`
  e `book_appointment` são as duas portas públicas do agendamento.
- No painel do Supabase: desative o cadastro de novos usuários em Authentication e use uma senha forte.
