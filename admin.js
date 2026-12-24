const $ = s => document.querySelector(s);
const TZ = "America/Sao_Paulo";
const login = $("#login"), agenda = $("#agenda"), lista = $("#lista"), aviso = $("#aviso"), botaoSair = $("#sair");
const SITUACOES = { confirmed: "Confirmar", completed: "Concluir", cancelled: "Cancelar" };
const ROTULOS = { pending: "Pendente", confirmed: "Confirmado", completed: "Concluído", cancelled: "Cancelado" };
let token = null; // só na memória: recarregar a página pede o login de novo

const el = (tag, props = {}, ...filhos) => {
    const no = Object.assign(document.createElement(tag), props);
    no.append(...filhos);
    return no;
};
const diaSP = d => d.toLocaleDateString("en-CA", { timeZone: TZ });

function fecharSessao(mensagem = "") {
    token = null;
    agenda.hidden = botaoSair.hidden = true;
    login.hidden = false;
    lista.replaceChildren();
    aviso.textContent = mensagem;
}

async function carregarFechados() {
    const hoje = diaSP(new Date());
    $("#formFechado").elements.dia.min = hoje;
    const dias = await api(`/rest/v1/closed_dates?select=day,reason&day=gte.${hoje}&order=day`, { token });
    $("#listaFechados").replaceChildren(...dias.map(d => {
        const data = d.day.split("-").reverse().join("/");
        const reabrir = el("button", { type: "button", className: "btn btn-linha btn-mini", textContent: "Reabrir" });
        reabrir.setAttribute("aria-label", "Reabrir " + data);
        reabrir.addEventListener("click", async () => {
            try {
                await api("/rest/v1/closed_dates?day=eq." + d.day, { metodo: "DELETE", token });
                await carregarFechados();
                aviso.textContent = data + " reaberto.";
            } catch (erro) { aviso.textContent = "Não foi reaberto: " + erro.message; }
        });
        return el("li", {}, el("span", { textContent: d.reason ? `${data}, ${d.reason}` : data }), reabrir);
    }));
}

$("#formFechado").addEventListener("submit", async e => {
    e.preventDefault();
    const form = e.target, dia = form.elements.dia.value;
    try {
        const marcados = await api(`/rest/v1/appointments?select=id&status=in.(pending,confirmed)&starts_at=gte.${dia}T00:00:00-03:00&starts_at=lte.${dia}T23:59:59-03:00`, { token });
        if (marcados.length && !confirm(`Há ${marcados.length} horário(s) marcado(s) nesse dia. Eles não são cancelados sozinhos. Fechar mesmo assim?`)) return;
        await api("/rest/v1/closed_dates", { corpo: { day: dia, reason: form.elements.motivo.value.trim() || null }, token });
        form.reset();
        await carregarFechados();
        aviso.textContent = "Dia fechado.";
    } catch (erro) {
        aviso.textContent = erro.codigo === "23505" ? "Esse dia já está fechado." : "Não foi salvo: " + erro.message;
    }
});

async function carregar(silencioso) {
    if (!token) return;
    if (!silencioso) aviso.textContent = "Carregando...";
    try {
        const hoje = diaSP(new Date());
        const itens = await api("/rest/v1/appointments?select=id,customer_name,customer_phone,starts_at,status,services(name,price),professionals(name)"
            + `&starts_at=gte.${hoje}T00:00:00-03:00&order=starts_at`, { token });
        const deHoje = itens.filter(a => a.status !== "cancelled" && diaSP(new Date(a.starts_at)) === hoje).length;
        const pendentes = itens.filter(a => a.status === "pending").length;
        $("#resumo").textContent = `${deHoje} para hoje, ${pendentes} aguardando confirmação`;
        aviso.textContent = itens.length ? "" : "Nenhum agendamento de hoje em diante.";
        let ultimo = "";
        lista.replaceChildren(...itens.flatMap(a => {
            const dia = new Date(a.starts_at).toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long", timeZone: TZ });
            const titulo = dia !== ultimo ? [el("h2", { className: "dia-titulo", textContent: dia })] : [];
            ultimo = dia;
            return [...titulo, cartao(a)];
        }));
    } catch (erro) {
        if (erro.status === 401) fecharSessao("Sua sessão expirou. Entre de novo.");
        else aviso.textContent = erro.message;
    }
}

function cartao(a) {
    const quando = new Date(a.starts_at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: TZ });
    const dia = new Date(a.starts_at).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", timeZone: TZ });
    const fone = a.customer_phone.replace(/\D/g, "");
    const wa = el("a", {
        className: "btn btn-linha btn-mini", textContent: "WhatsApp", target: "_blank", rel: "noopener noreferrer",
        href: `https://wa.me/55${fone}?text=${encodeURIComponent(`Olá, ${a.customer_name}! Sobre seu horário na Barbearia Elite em ${dia} às ${quando}.`)}`
    });
    const botoes = Object.entries(SITUACOES).map(([valor, texto]) => {
        const b = el("button", { type: "button", className: "btn btn-linha btn-mini", textContent: texto });
        b.setAttribute("aria-pressed", a.status === valor);
        b.addEventListener("click", async () => {
            if (valor === "cancelled" && !confirm(`Cancelar o horário de ${a.customer_name}?`)) return;
            b.disabled = true;
            try {
                await api("/rest/v1/appointments?id=eq." + encodeURIComponent(a.id), { metodo: "PATCH", corpo: { status: valor }, token });
                await carregar(true);
                aviso.textContent = "Situação salva.";
            } catch (erro) {
                await carregar(true);
                aviso.textContent = erro.codigo === "23P01"
                    ? "Não foi salvo: outro cliente já ocupa esse horário."
                    : "Não foi salvo: " + erro.message;
            }
        });
        return b;
    });
    return el("article", { className: "cartao " + a.status },
        el("time", { textContent: quando, dateTime: a.starts_at }),
        el("div", {},
            el("strong", { textContent: a.customer_name }),
            el("p", { textContent: `${a.services.name} com ${a.professionals.name}, R$ ${Number(a.services.price).toFixed(2).replace(".", ",")}` }),
            el("p", { textContent: `${ROTULOS[a.status]}. Telefone ${a.customer_phone}` })),
        el("div", { className: "acoes-cartao" }, ...botoes, wa));
}

login.addEventListener("submit", async e => {
    e.preventDefault();
    const botao = login.querySelector("button");
    botao.disabled = true;
    aviso.textContent = "Entrando...";
    try {
        const r = await api("/auth/v1/token?grant_type=password", {
            corpo: { email: login.elements.email.value, password: login.elements.senha.value }
        });
        const perfil = await api("/rest/v1/profiles?select=role&user_id=eq." + encodeURIComponent(r.user.id), { token: r.access_token });
        if (!perfil.length) {
            await api("/auth/v1/logout", { metodo: "POST", token: r.access_token }).catch(() => {});
            aviso.textContent = "Esta conta não tem acesso à agenda.";
        } else {
            token = r.access_token;
            login.reset();
            login.hidden = true;
            agenda.hidden = botaoSair.hidden = false;
            await carregar();
            await carregarFechados();
        }
    } catch {
        aviso.textContent = "Não foi possível entrar. Confira o e-mail e a senha.";
    }
    botao.disabled = false;
});
$("#atualizar").addEventListener("click", () => carregar());
botaoSair.addEventListener("click", async () => {
    await api("/auth/v1/logout", { metodo: "POST", token }).catch(() => {});
    fecharSessao("Você saiu.");
});
setInterval(() => { if (!document.hidden) carregar(true); }, 60000);
