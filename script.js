const $ = s => document.querySelector(s);
const TZ = "America/Sao_Paulo";
const semMovimento = matchMedia("(prefers-reduced-motion: reduce)").matches;
const reais = v => Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const hora = iso => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: TZ });
const diaSP = d => d.toLocaleDateString("en-CA", { timeZone: TZ });
const linkWa = texto => `https://wa.me/${CONFIG.whatsapp}?text=${encodeURIComponent(texto)}`;
const el = (tag, props = {}, ...filhos) => {
    const no = Object.assign(document.createElement(tag), props);
    no.append(...filhos);
    return no;
};

document.documentElement.classList.add("js");
document.querySelectorAll("[data-wa]").forEach(a =>
    Object.assign(a, { href: linkWa(a.dataset.wa), target: "_blank", rel: "noopener noreferrer" }));
if (CONFIG.endereco) Object.assign($("#endereco"), { textContent: CONFIG.endereco, hidden: false });

// Foto que não carregou some e deixa o fundo escuro
document.addEventListener("error", e => { if (e.target.tagName === "IMG") e.target.classList.add("falhou"); }, true);
document.querySelectorAll("img[src]").forEach(i => { if (i.complete && !i.naturalWidth) i.classList.add("falhou"); });

/* ---------- Movimento ---------- */
const menuBtn = $("#menuBtn"), menu = $("#menu"), topo = $("#topo"), barra = $("#barra");
const fecharMenu = () => { menu.classList.remove("aberto"); menuBtn.setAttribute("aria-expanded", "false"); };
menuBtn.addEventListener("click", () => {
    menuBtn.setAttribute("aria-expanded", menu.classList.toggle("aberto"));
    topo.classList.toggle("solido", menu.classList.contains("aberto") || scrollY > 40);
});
menu.addEventListener("click", e => { if (e.target.closest("a")) fecharMenu(); });
document.addEventListener("keydown", e => { if (e.key === "Escape") fecharMenu(); });

document.addEventListener("pointerdown", e => {
    const botao = e.target.closest(".btn");
    if (!botao || semMovimento) return;
    const r = botao.getBoundingClientRect();
    const onda = el("span", { className: "onda" });
    onda.style.left = e.clientX - r.left + "px";
    onda.style.top = e.clientY - r.top + "px";
    onda.addEventListener("animationend", () => onda.remove());
    botao.append(onda);
});

let agendaNaTela = false, quadro = false;
function aoRolar() {
    quadro = false;
    topo.classList.toggle("solido", scrollY > 40);
    barra.classList.toggle("visivel", scrollY > innerHeight * .7 && !agendaNaTela);
    if (semMovimento) return;
    if (scrollY < innerHeight) $(".fundo").style.translate = `0 ${scrollY * .22}px`;
    const foto = $(".paralaxe"), r = foto.parentElement.getBoundingClientRect();
    if (r.bottom > 0 && r.top < innerHeight)
        foto.style.translate = `0 ${((r.top + r.height / 2 - innerHeight / 2) / innerHeight) * -7}%`;
}
addEventListener("scroll", () => { if (!quadro) { quadro = true; requestAnimationFrame(aoRolar); } }, { passive: true });
new IntersectionObserver(([e]) => { agendaNaTela = e.isIntersecting; aoRolar(); }, { rootMargin: "0px 0px -30% 0px" }).observe($("#agendar"));
const observar = new IntersectionObserver(entradas => entradas.forEach(e => {
    if (e.isIntersecting) { e.target.classList.add("na-tela"); observar.unobserve(e.target); }
}), { threshold: .12 });
document.querySelectorAll(".revela").forEach(n => observar.observe(n));
aoRolar();

/* ---------- Galeria ---------- */
const lupa = $("#lupa"), lupaImg = $("#lupaImg");
const fotos = [...document.querySelectorAll(".mosaico img")];
let atual = 0;
function mostrar(i) {
    atual = (i + fotos.length) % fotos.length;
    lupaImg.classList.remove("falhou");
    lupaImg.src = fotos[atual].src.replace("w=900", "w=1600");
    lupaImg.alt = fotos[atual].alt;
}
fotos.forEach((f, i) => f.parentElement.addEventListener("click", () => { mostrar(i); lupa.showModal(); }));
$("#anterior").addEventListener("click", () => mostrar(atual - 1));
$("#proxima").addEventListener("click", () => mostrar(atual + 1));
$("#fechar").addEventListener("click", () => lupa.close());
lupa.addEventListener("click", e => { if (e.target === lupa) lupa.close(); });
lupa.addEventListener("keydown", e => {
    if (e.key === "ArrowLeft") mostrar(atual - 1);
    if (e.key === "ArrowRight") mostrar(atual + 1);
});

/* ---------- Horários de funcionamento ---------- */
const NOMES = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
let expediente = [1, 2, 3, 4, 5, 6].map(d => ({ professional_id: null, weekday: d, opening_time: "09:00", closing_time: d === 6 ? "17:00" : "19:00" }));
const curta = t => t.slice(0, 5).replace(":00", "h").replace(":", "h");
const relogio = () => new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: TZ });
const geral = d => expediente.filter(h => h.professional_id === null && h.weekday === d)
    .sort((a, b) => a.opening_time.localeCompare(b.opening_time));
let fechados = new Map(); // "AAAA-MM-DD" -> motivo
const somarDias = (iso, n) => new Date(Date.parse(iso + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10);
const textoDia = d => geral(d).map(h => `${curta(h.opening_time)} às ${curta(h.closing_time)}`).join(" e ") || "Fechado";

function pintarExpediente() {
    const agora = new Date();
    const hoje = new Date(diaSP(agora) + "T12:00:00Z").getUTCDay();
    const agoraHora = relogio();

    const grupos = [];
    [1, 2, 3, 4, 5, 6, 0].forEach(d => {
        const ultimo = grupos.at(-1);
        if (ultimo && ultimo.texto === textoDia(d)) ultimo.dias.push(d);
        else grupos.push({ texto: textoDia(d), dias: [d] });
    });
    $("#listaHorarios").replaceChildren(...grupos.map(g => el("div",
        { className: g.dias.includes(hoje) ? "hoje" : "" },
        el("dt", { textContent: g.dias.length > 1 ? `${NOMES[g.dias[0]]} a ${NOMES[g.dias.at(-1)].toLowerCase()}` : NOMES[g.dias[0]] }),
        el("dd", { textContent: g.texto }))));

    const proximos = [...fechados].filter(([dia]) => dia >= diaSP(agora) && dia <= somarDias(diaSP(agora), 30));
    $("#diasFechados").textContent = proximos.length ? "Não abrimos em " + proximos.map(([dia, motivo]) =>
        dia.split("-").reverse().slice(0, 2).join("/") + (motivo ? ` (${motivo})` : "")).join(", ") + "." : "";

    const situacao = $("#situacao");
    const hojeISO = diaSP(agora);
    const aberto = !fechados.has(hojeISO) && geral(hoje).find(h => agoraHora >= h.opening_time.slice(0, 5) && agoraHora < h.closing_time.slice(0, 5));
    situacao.classList.toggle("aberta", !!aberto);
    if (aberto) { situacao.textContent = `Aberto agora, fecha às ${curta(aberto.closing_time)}`; return; }
    for (let i = 0; i <= 14; i++) {
        const d = (hoje + i) % 7;
        const prox = geral(d).find(h => i > 0 || h.opening_time.slice(0, 5) > agoraHora);
        if (!prox || fechados.has(somarDias(hojeISO, i))) continue;
        const quando = i === 0 ? "hoje" : i === 1 ? "amanhã" : i < 7 ? NOMES[d].toLowerCase()
            : "em " + somarDias(hojeISO, i).split("-").reverse().slice(0, 2).join("/");
        situacao.textContent = `Fechado agora. Abre ${quando} às ${curta(prox.opening_time)}`;
        return;
    }
}

/* ---------- Serviços ---------- */
const FOTOS = { corte: "photo-1647140655214-e4a2d914971f", barba: "photo-1599011176306-4a96f1516d4d", combo: "photo-1599351431202-1e0f0137899a" };
const tipo = nome => nome.includes("+") ? "combo" : /barba/i.test(nome) ? "barba" : "corte";
let servicos = [], barbeiros = [];

function economia(s) {
    const partes = s.name.split("+").map(p => p.trim().toLowerCase());
    if (partes.length < 2) return 0;
    const itens = partes.map(p => servicos.find(o => o !== s && o.name.toLowerCase().startsWith(p)));
    return itens.every(Boolean) ? itens.reduce((t, o) => t + Number(o.price), 0) - s.price : 0;
}

function destacar(t) {
    document.querySelectorAll(".vitrine img").forEach(i => i.classList.toggle("ativa", i.dataset.foto === t));
}
["pointerover", "focusin"].forEach(ev => $("#listaServicos").addEventListener(ev, e => {
    const li = e.target.closest("li");
    if (li) destacar(li.dataset.foto);
}));

function pintarServicos() {
    $("#listaServicos").replaceChildren(...servicos.map(s => {
        const t = tipo(s.name), ganho = economia(s);
        const info = el("div", {}, el("h3", { textContent: s.name }), el("p", { textContent: s.description || "" }),
            el("small", { textContent: `${s.duration_minutes} min` }));
        if (ganho > 0) info.append(el("span", { className: "economia", textContent: `Você economiza ${reais(ganho)}` }));
        const botao = el("button", { type: "button", className: "btn btn-linha btn-mini", textContent: "Agendar" });
        botao.setAttribute("aria-label", "Agendar " + s.name);
        botao.addEventListener("click", () => {
            if (form.hidden) { $("#agendar").scrollIntoView(); return; }
            escolha.servico = s;
            escolha.hora = null;
            form.querySelector(`[name=servico][value="${s.id}"]`).checked = true;
            resumo();
            irPara(barbeiros.length > 1 && !escolha.barbeiro ? 0 : 1);
            $("#agendar").scrollIntoView();
        });
        const li = el("li", {},
            el("img", { className: "miniatura", src: `https://images.unsplash.com/${FOTOS[t]}?auto=format&fit=crop&w=700&q=70`, alt: "", loading: "lazy" }),
            info, el("div", { className: "preco" }, el("b", { textContent: reais(s.price) }), botao));
        li.dataset.foto = t;
        return li;
    }));
}

/* ---------- Agendamento ---------- */
const form = $("#formAgenda"), feito = $("#feito"), aviso = $("#aviso"), avancar = $("#avancar"), voltar = $("#voltar");
const { nome, telefone } = form.elements;
const paineis = [...form.querySelectorAll(".passo")];
const escolha = { servico: null, barbeiro: null, dia: null, hora: null };
let passo = 0, pedido = 0;

function opcao(grupo, valor, conteudo, aoEscolher, marcado, desativado) {
    const input = el("input", { type: "radio", name: grupo, value: valor, checked: !!marcado, disabled: !!desativado });
    input.addEventListener("change", aoEscolher);
    return el("label", { className: "escolha" }, input, el("span", {}, ...conteudo));
}

const dataCurta = iso => new Date(iso + "T12:00:00Z").toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit", timeZone: "UTC" });

function resumo() {
    $("#rServico").textContent = escolha.servico?.name || "A escolher";
    $("#rBarbeiro").textContent = escolha.barbeiro?.name || "A escolher";
    $("#rQuando").textContent = escolha.hora ? `${dataCurta(escolha.dia)}, ${hora(escolha.hora)}` : "A escolher";
    $("#rTotal").textContent = reais(escolha.servico?.price || 0);
}

function diasDoBarbeiro() {
    const proprios = expediente.filter(h => h.professional_id === escolha.barbeiro?.id);
    return new Set((proprios.length ? proprios : expediente.filter(h => h.professional_id === null)).map(h => h.weekday));
}

function pintarDias() {
    const abertos = diasDoBarbeiro();
    const base = new Date(diaSP(new Date()) + "T12:00:00Z");
    const dias = Array.from({ length: 21 }, (_, i) => {
        const d = new Date(base.getTime() + i * 864e5);
        const encerrado = i === 0 && !geral(d.getUTCDay()).some(h => relogio() < h.closing_time.slice(0, 5));
        return { iso: d.toISOString().slice(0, 10), d, fechado: !abertos.has(d.getUTCDay()) || encerrado || fechados.has(d.toISOString().slice(0, 10)) };
    });
    if (!dias.some(x => x.iso === escolha.dia && !x.fechado)) escolha.dia = dias.find(x => !x.fechado)?.iso || null;
    const parte = (d, o) => d.toLocaleDateString("pt-BR", { ...o, timeZone: "UTC" }).replace(".", "");
    $("#opDias").replaceChildren(...dias.map(x => opcao("dia", x.iso,
        [parte(x.d, { weekday: "short" }), el("b", { textContent: x.d.getUTCDate() }), parte(x.d, { month: "short" })],
        () => { escolha.dia = x.iso; escolha.hora = null; resumo(); pintarHoras(); },
        x.iso === escolha.dia, x.fechado)));
}

async function pintarHoras() {
    const caixa = $("#opHoras");
    if (!escolha.dia) { caixa.textContent = "Não há dias abertos nas próximas semanas."; return; }
    const meu = ++pedido;
    caixa.textContent = "Buscando horários...";
    try {
        const livres = await api("/rest/v1/rpc/get_available_slots", {
            corpo: { p_service: escolha.servico.id, p_professional: escolha.barbeiro.id, p_date: escolha.dia }
        });
        if (meu !== pedido) return;
        if (!livres.includes(escolha.hora)) { escolha.hora = null; resumo(); }
        if (!livres.length) { caixa.textContent = "Sem horários livres nesse dia. Escolha outra data."; return; }
        const turnos = [["Manhã", h => h < "12:00"], ["Tarde", h => h >= "12:00" && h < "18:00"], ["Noite", h => h >= "18:00"]];
        caixa.replaceChildren(...turnos.flatMap(([rotulo, cabe]) => {
            const lista = livres.filter(iso => cabe(hora(iso)));
            return lista.length ? [el("p", { className: "turno", textContent: rotulo }),
                el("div", { className: "horas" }, ...lista.map(iso => opcao("hora", iso, [hora(iso)],
                    () => { escolha.hora = iso; aviso.textContent = ""; resumo(); }, iso === escolha.hora)))] : [];
        }));
    } catch {
        if (meu === pedido) caixa.textContent = "Não foi possível buscar os horários. Escolha o dia novamente.";
    }
}

function irPara(n, focar) {
    passo = n;
    paineis.forEach((p, i) => p.hidden = i !== n);
    form.querySelectorAll(".passos li").forEach((li, i) => {
        li.classList.toggle("atual", i === n);
        li.classList.toggle("feito-passo", i < n);
    });
    voltar.hidden = n === 0;
    avancar.textContent = n === 2 ? "Confirmar agendamento" : "Continuar";
    aviso.textContent = "";
    form.hidden = false;
    feito.hidden = true;
    if (n === 1) { pintarDias(); pintarHoras(); }
    if (focar) paineis[n].querySelector("input:not(:disabled)")?.focus({ preventScroll: true });
}
voltar.addEventListener("click", () => irPara(passo - 1, true));
$("#outro").addEventListener("click", () => { escolha.hora = null; form.reset(); escolha.servico = null; resumo(); irPara(0, true); });

telefone.addEventListener("input", () => {
    const n = telefone.value.replace(/\D/g, "").slice(0, 11);
    telefone.value = n.length < 3 ? n : `(${n.slice(0, 2)}) ${n.slice(2, n.length > 10 ? 7 : 6)}${n.length > 6 ? "-" + n.slice(n.length > 10 ? 7 : 6) : ""}`;
});

form.addEventListener("submit", async e => {
    e.preventDefault();
    if (passo === 0) {
        if (!escolha.servico || !escolha.barbeiro) { aviso.textContent = !escolha.servico ? "Escolha um serviço." : "Escolha o barbeiro."; return; }
        irPara(1, true);
    } else if (passo === 1) {
        if (!escolha.hora) { aviso.textContent = "Escolha um horário livre."; return; }
        irPara(2, true);
    } else {
        const quem = nome.value.trim();
        if (quem.length < 2) { aviso.textContent = "Informe seu nome."; nome.focus(); return; }
        if (telefone.value.replace(/\D/g, "").length < 10) { aviso.textContent = "Informe um telefone com DDD."; telefone.focus(); return; }
        avancar.disabled = true;
        avancar.textContent = "Reservando...";
        try {
            await api("/rest/v1/rpc/book_appointment", {
                corpo: { p_service: escolha.servico.id, p_professional: escolha.barbeiro.id, p_starts_at: escolha.hora, p_name: quem, p_phone: telefone.value }
            });
            const quando = `${escolha.dia.split("-").reverse().join("/")} às ${hora(escolha.hora)}`;
            $("#feitoTexto").textContent = `${escolha.servico.name} em ${quando}. A barbearia vai confirmar pelo WhatsApp.`;
            $("#feitoWa").href = linkWa(`Olá! Reservei ${escolha.servico.name} para ${quando}. Meu nome é ${quem}.`);
            form.hidden = true;
            feito.hidden = false;
            feito.querySelector("h3").focus({ preventScroll: true });
        } catch (erro) {
            if (/disponível/.test(erro.message)) { escolha.hora = null; resumo(); irPara(1); }
            else avancar.textContent = "Confirmar agendamento";
            aviso.textContent = erro.message;
        }
        avancar.disabled = false;
    }
});

/* ---------- Dados do banco ---------- */
async function carregar() {
    // se esta consulta falhar, o banco ainda recusa os dias fechados
    fechados = await api("/rest/v1/closed_dates?select=day,reason&order=day")
        .then(l => new Map(l.map(x => [x.day, x.reason])), () => new Map());
    try {
        const [s, b, h] = await Promise.all([
            api("/rest/v1/services?select=id,name,description,price,duration_minutes&active=eq.true&order=price"),
            api("/rest/v1/professionals?select=id,name&active=eq.true&order=name"),
            api("/rest/v1/working_hours?select=professional_id,weekday,opening_time,closing_time&active=eq.true")
        ]);
        if (!s.length || !b.length || !h.length) throw new Error("sem cadastro");
        const ordem = { corte: 0, barba: 1, combo: 2 };
        servicos = s.sort((x, y) => ordem[tipo(x.name)] - ordem[tipo(y.name)] || x.price - y.price);
        barbeiros = b; expediente = h;
        pintarServicos();
        $("#opServicos").replaceChildren(...servicos.map(x => opcao("servico", x.id,
            [el("span", { textContent: x.name }), el("span", { textContent: reais(x.price) })],
            () => { escolha.servico = x; escolha.hora = null; aviso.textContent = ""; resumo(); })));
        if (barbeiros.length === 1) escolha.barbeiro = barbeiros[0];
        else {
            $("#campoBarbeiro").hidden = false;
            $("#opBarbeiros").replaceChildren(...barbeiros.map(x => opcao("barbeiro", x.id, [x.name],
                () => { escolha.barbeiro = x; escolha.hora = null; aviso.textContent = ""; resumo(); })));
        }
        resumo();
    } catch {
        form.hidden = true;
        $("#semAgenda").hidden = false;
    }
    pintarExpediente();
}
pintarExpediente();
carregar();
