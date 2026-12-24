// Tudo o que muda de uma barbearia para outra. Valores públicos: quem protege os
// dados são as permissões e o RLS do Supabase. Nunca coloque aqui a chave service_role.
const CONFIG = {
    url: "https://aqslfyeforrdfjjicwhm.supabase.co",
    chave: "sb_publishable_9Gi315KbXx9V5GM9epgKrA_E5MD7f7R",
    whatsapp: "5511999999999", // TROCAR pelo número real, com 55 e DDD
    endereco: ""               // opcional: aparece em "Horários" quando preenchido
};

async function api(caminho, { corpo, metodo, token } = {}) {
    const headers = { apikey: CONFIG.chave, "Content-Type": "application/json" };
    if (token) headers.Authorization = "Bearer " + token;
    const r = await fetch(CONFIG.url + caminho, {
        method: metodo || (corpo ? "POST" : "GET"),
        headers,
        body: corpo ? JSON.stringify(corpo) : undefined
    });
    const texto = await r.text();
    const dados = texto ? JSON.parse(texto) : null;
    if (!r.ok) {
        const erro = new Error(dados?.message || dados?.msg || dados?.error_description || "Falha na conexão.");
        erro.codigo = dados?.code;
        erro.status = r.status;
        throw erro;
    }
    return dados;
}
