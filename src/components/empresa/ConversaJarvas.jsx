import { useEffect, useId, useRef, useState } from "react";
import { Check, CheckCircle2, Keyboard, Mic, MicOff, Pause, RotateCcw, Send, Volume2, VolumeX } from "lucide-react";
import ThinkingOrb from "../ThinkingOrb.jsx";
import { API_URL, api } from "../../lib/api.js";
import AbastecerCaixa from "./AbastecerCaixa.jsx";
import { useI18n } from "../../lib/i18n.jsx";
import {
  confirmaMontagem, paraFala, pareceEco, segmentosDeFala, fraseIncompleta,
  semEco, nomeAssistente, saudacao, dinheiro,
} from "../../../shared/jarvas.js";

// A abertura é livre: o empresário explica o que precisa, sem opções prontas.
const CHIPS_ABERTURA = [];

// Conversa assistida por voz com o Rico, sem botão de falar.
//
// Um toque no orb abre a conversa (o navegador exige um gesto para liberar o
// som e o microfone). Daí em diante é mãos livres, como numa ligação:
// - o microfone fica aberto o tempo todo, sem pausa, nos dois sentidos;
// - a pessoa começa a falar por cima e o Rico para na hora: um detector de
//   fala simultânea compara, a cada quadro, o volume do microfone com o da
//   voz dele (e aprende quanto da voz dele vaza de volta para o microfone);
// - se o Rico já ia responder e a pessoa continua falando, ele desiste da
//   resposta e junta tudo o que ela disse numa vez só;
// - quando a pessoa termina, o Rico responde sem esperar clique nenhum;
// - o que o reconhecimento transcreve da própria voz dele é descartado (eco).
// Um novo toque no orb pausa e retoma. Sem microfone, a mesma conversa segue
// digitando.
//
// Voz: só a voz humana do ElevenLabs, pelo servidor, nunca a voz robótica do
// navegador. A fala é tocada frase por frase (as fixas já vêm gravadas); se
// alguma frase não tiver áudio (crédito do mês no teto ou falha do
// ElevenLabs), ela aparece só na legenda e o resto segue falado.
// O que a pessoa diz é entendido por shared/jarvas.js.

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const SR = typeof window !== "undefined" ? window.SpeechRecognition || window.webkitSpeechRecognition : null;
// Ritmo da conversa. Calibrado para não atropelar ninguém: a pessoa termina
// a frase, e o Rico só para de falar quando alguém realmente fala por cima.
const PAUSA_FIM_FALA = 600;         // buffer fim: 600ms silêncio encerra a vez da pessoa
const PAUSA_FIM_PARCIAL = 900;      // idem, quando a última parte ainda não é final
const PAUSA_EXTRA_INCOMPLETA = 600; // frase parada em "e…", "para…": espera mais
const PAUSA_RESPOSTA_COMPLETA = 180;  // buffer início: 180ms após resposta curta
const PALAVRAS_PARA_INTERROMPER = 3; // precisa de 3 palavras transcritas para interromper
const FALA_SIMULTANEA_MS = 150;    // 150ms de voz real para interromper (rápido, mas não noise)
const APRENDE_ECO_MS = 450;        // 450ms para calibrar eco antes de comparar
const ECO_FALANDO = 0.45;          // 45% de pares = eco (menos agressivo para preservar input real)
const CARENCIA_POS_FALA = 0;       // sem carência pós-fala: usuário pode falar imediatamente

const ESTADO_ORB = { parado: "idle", conectando: "connecting", falando: "speaking", ouvindo: "listening", pensando: "thinking", pausado: "idle", montando: "thinking", concluido: "idle" };
const STATUS = {
  parado: "Toque no orbe para conversar com a {nome}",
  conectando: "Conectando…",
  falando: "{nome} falando · pode interromper",
  ouvindo: "Ouvindo…",
  pensando: "Pensando…",
  pausado: "Pausado · toque no orbe para continuar",
  montando: "Publicando a campanha…",
  concluido: "",
};

// Fim da conversa: publica dentro do próprio fluxo (sem voltar para a criação
// manual). Sem saldo, oferece o depósito aqui mesmo; com impedimento real,
// salva como rascunho e diz o motivo.
export default function ConversaJarvas({ emp, db, up, aviso: avisoApp, onAcompanhar, onRascunho, irParaPlano }) {
  const id = useId();
  const { locale } = useI18n();
  const nome = nomeAssistente(locale);
  const [fase, setFase] = useState("parado");
  const [legenda, setLegenda] = useState({ palavras: [], ate: 0 });
  const [anuncio, setAnuncio] = useState("");
  const [ouvido, setOuvido] = useState("");
  const [chips, setChips] = useState([]);
  const [linhasResumo, setLinhasResumo] = useState(null);
  const [modoTexto, setModoTexto] = useState(!SR);
  const [texto, setTexto] = useState("");
  const [mudo, setMudo] = useState(false);
  const [micDesligado, setMicDesligado] = useState(false);
  const [aviso, setAviso] = useState("");
  const [resultado, setResultado] = useState(null);
  const [contador, setContador] = useState(null);
  const [tamanho, setTamanho] = useState(() => (window.innerWidth < 480 ? 148 : 184));

  const respostas = useRef({});
  const campo = useRef(null);
  const historico = useRef([]);
  const campanhaAcumulada = useRef({});
  const impedimentos = useRef([]);
  const geracao = useRef(0);
  const faseRef = useRef("parado");
  const nivel = useRef(0);
  const ctx = useRef(null);
  const audioEl = useRef(null);
  const analisadorVoz = useRef(null);
  const analisadorMic = useRef(null);
  const micStream = useRef(null);
  const rec = useRef(null);
  const escutando = useRef(false);  // a escuta contínua deve ficar ligada
  const interromper = useRef(null);
  const falaAtual = useRef("");     // o que o Rico está dizendo (para filtrar eco)
  const fimDaFala = useRef(0);      // quando o Rico terminou de falar
  const duplex = useRef({ vazamento: 0.6, piso: 0.01, acima: 0, inicio: 0 }); // detector de fala simultânea
  const respostaId = useRef(0);     // resposta em preparo (cancelada se a pessoa continuar falando)
  const ultimoDito = useRef("");    // o que a pessoa disse na última vez
  const vez = useRef({ final: "", parcial: "", timer: null });
  const ocupado = useRef(false);    // processando uma resposta
  const cacheAudio = useRef(new Map());
  const vozHumana = useRef(null);
  const mudoRef = useRef(false);
  const micDesligadoRef = useRef(false);
  const modoTextoRef = useRef(modoTexto);
  const entrada = useRef(null);
  mudoRef.current = mudo;
  modoTextoRef.current = modoTexto;

  const mudarFase = (f) => { faseRef.current = f; setFase(f); };

  useEffect(() => {
    const ajustar = () => setTamanho(window.innerWidth < 480 ? 148 : 184);
    window.addEventListener("resize", ajustar);
    // A conversa abre sozinha, já com a primeira pergunta. O toque em "Criar
    // com IA" costuma liberar o som; se o navegador ainda segurar o áudio, o
    // primeiro toque na tela destrava e a legenda mostra a fala nesse meio-tempo.
    let vivo = true;
    const abrir = () => { if (vivo && faseRef.current === "parado") comecar(); };
    const destravar = () => ctx.current?.resume?.();
    window.addEventListener("pointerdown", destravar);
    fetch(`${API_URL}/api/jarvas/voz`, { credentials: "include" }).then((r) => r.json()).then((r) => {
      vozHumana.current = !!r?.disponivel;
      if (r?.disponivel) obterAudio(primeiraFala());
    }).catch(() => { vozHumana.current = false; }).finally(() => {
      // Conversa em andamento no servidor: retoma de onde parou, com o mesmo
      // contador de perguntas.
      api("/jarvas/conversa").then((r) => {
        if (vivo && r?.mensagens > 0 && faseRef.current === "parado") comecar(r); else abrir();
      });
    });
    return () => {
      vivo = false;
      window.removeEventListener("pointerdown", destravar);
      window.removeEventListener("resize", ajustar);
      geracao.current++;
      escutando.current = false;
      pararFala();
      pararEscuta();
      micStream.current?.getTracks().forEach((t) => t.stop());
      ctx.current?.close?.();
      for (const p of cacheAudio.current.values()) p.then((u) => u && URL.revokeObjectURL(u));
    };
  }, []);

  // A cada quadro: volume para o orb e detector de fala simultânea.
  // Enquanto o Rico fala, o microfone capta um pouco da voz dele (vazamento
  // da caixa de som). O detector aprende essa proporção e, quando o microfone
  // fica acima dela por FALA_SIMULTANEA_MS, é a pessoa falando: ele para.
  useEffect(() => {
    let q, ultimo = performance.now();
    const bufMic = new Uint8Array(512), bufVoz = new Uint8Array(512);
    const rms = (an, buf) => {
      an.getByteTimeDomainData(buf);
      let soma = 0;
      for (let i = 0; i < buf.length; i++) { const v = (buf[i] - 128) / 128; soma += v * v; }
      return Math.sqrt(soma / buf.length);
    };
    const passo = (t) => {
      const dt = Math.min(100, t - ultimo);
      ultimo = t;
      const mic = analisadorMic.current ? rms(analisadorMic.current, bufMic) : 0;
      const voz = analisadorVoz.current ? rms(analisadorVoz.current, bufVoz) : 0;
      const f = faseRef.current;
      const d = duplex.current;
      if (f === "falando" && analisadorMic.current && !mudoRef.current) {
        const desde = t - d.inicio;
        const esperado = d.vazamento * voz + d.piso;
        if (voz > 0.015 && (desde < APRENDE_ECO_MS || mic < esperado * 1.4))
          d.vazamento = d.vazamento * 0.92 + Math.min(2, Math.max(0, mic - d.piso) / voz) * 0.08;
        const limite = d.vazamento * voz * 1.8 + d.piso * 2.5 + 0.02;
        if (desde > APRENDE_ECO_MS && mic > limite) d.acima += dt; else d.acima = Math.max(0, d.acima - dt);
        if (d.acima > FALA_SIMULTANEA_MS) { d.acima = 0; interromperPorFala(); }
      } else {
        d.acima = 0;
        // Ruído de fundo: desce rápido, sobe devagar (fala não vira "ruído").
        d.piso = mic < d.piso ? d.piso * 0.9 + mic * 0.1 : d.piso * 0.999 + Math.min(mic, 0.05) * 0.001;
      }
      nivel.current = f === "falando" ? Math.min(1, voz * 4.5) : f === "ouvindo" ? Math.min(1, mic * 4.5) : 0;
      q = requestAnimationFrame(passo);
    };
    q = requestAnimationFrame(passo);
    return () => cancelAnimationFrame(q);
  }, []);

  // A pessoa começou a falar: o Rico para de falar ou desiste da resposta
  // que estava preparando (e o que ela disse antes se junta ao que vem agora).
  const interromperPorFala = () => {
    const f = faseRef.current;
    if (f === "falando") { pararFala(); mudarFase("ouvindo"); }
    else if (f === "pensando") {
      respostaId.current++;
      ocupado.current = false;
      vez.current.final = `${ultimoDito.current} ${vez.current.final}`.trim();
      mudarFase("ouvindo");
    }
  };

  const primeiraFala = () => `${saudacao()} Me conte o que você precisa para sua empresa.`;

  // ---- som ---------------------------------------------------------------

  const prepararAudio = () => {
    if (ctx.current) { ctx.current.resume?.(); return; }
    const Ctx = window.AudioContext || window.webkitAudioContext;
    const el = new Audio();
    audioEl.current = el;
    if (!Ctx) return;
    const c = new Ctx();
    const an = c.createAnalyser();
    an.fftSize = 512;
    c.createMediaElementSource(el).connect(an);
    an.connect(c.destination);
    ctx.current = c;
    analisadorVoz.current = an;
  };

  // Áudio frase por frase: as frases fixas vêm gravadas do servidor e só as
  // frases com números próprios gastam crédito. Resolve com uma URL por frase
  // (null na frase que ficou sem áudio).
  const obterAudio = (t) => Promise.all(segmentosDeFala(t).map(obterFrase));

  const obterFrase = (t) => {
    const chave = paraFala(t);
    if (!cacheAudio.current.has(chave)) {
      const p = vozHumana.current === false ? Promise.resolve(null) : fetch(`${API_URL}/api/jarvas/voz`, {
        method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ texto: t }),
      }).then(async (r) => {
        if (!r.ok) {
          if (r.status === 503) vozHumana.current = false;
          cacheAudio.current.delete(chave);
          return null;
        }
        return URL.createObjectURL(await r.blob());
      }).catch(() => { cacheAudio.current.delete(chave); return null; });
      cacheAudio.current.set(chave, p);
    }
    return cacheAudio.current.get(chave);
  };

  const pararFala = () => {
    interromper.current?.();
    interromper.current = null;
  };

  // Fala com legenda palavra por palavra. Resolve ao terminar ou ao ser
  // interrompida (pela pessoa falando por cima, ou por um toque).
  // `valida`: a resposta ainda vale? (a pessoa pode ter voltado a falar
  // enquanto a voz era preparada).
  const falar = async (t, valida = null) => {
    const g = geracao.current;
    const palavras = t.split(/\s+/).filter(Boolean);
    falaAtual.current = t;
    // O que ficou no ouvido antes desta fala é velho (ou eco): começa limpo.
    clearTimeout(vez.current.timer);
    vez.current = { final: "", parcial: "", timer: null };
    setLegenda({ palavras, ate: 0 });
    setAnuncio(t);
    if (mudoRef.current) {
      setLegenda({ palavras, ate: palavras.length });
      return g === geracao.current;
    }
    const urls = await obterAudio(t);
    if (g !== geracao.current || (valida && !valida())) return false;
    duplex.current.inicio = performance.now();
    duplex.current.acima = 0;
    mudarFase("falando");

    await new Promise((fim) => {
      let acabou = false;
      const terminar = () => { if (!acabou) { acabou = true; fimDaFala.current = Date.now(); setLegenda((l) => ({ ...l, ate: l.palavras.length })); fim(); } };
      // Frases em sequência; a legenda avança pelas palavras de cada uma. Frase
      // sem áudio aparece na legenda, no tempo de leitura, sem voz.
      const el = audioEl.current;
      const frases = segmentosDeFala(t).map((f) => f.split(/\s+/).filter(Boolean).length);
      let i = 0, antes = 0, q, espera;
      const acompanhar = () => {
        if (el?.duration && falaAtual.current === t) setLegenda({ palavras, ate: antes + Math.ceil(frases[i] * Math.min(1, (el.currentTime + 0.15) / el.duration)) });
        if (!acabou) q = requestAnimationFrame(acompanhar);
      };
      const proxima = () => {
        cancelAnimationFrame(q);
        antes += frases[i] || 0;
        i += 1;
        if (i < frases.length && !acabou) tocar(); else terminar();
      };
      const tocar = () => {
        if (urls[i] && el) {
          el.src = urls[i];
          el.play().then(() => { q = requestAnimationFrame(acompanhar); }).catch(proxima);
        } else {
          // Uma fala nova (ex.: resultado da publicação) substitui a anterior na legenda.
          if (falaAtual.current === t) setLegenda({ palavras, ate: antes + frases[i] });
          espera = setTimeout(proxima, Math.min(600 + frases[i] * 220, 3500));
        }
      };
      if (el) { el.onended = proxima; el.onerror = proxima; }
      interromper.current = () => { el?.pause(); clearTimeout(espera); cancelAnimationFrame(q); terminar(); };
      if (frases.length) tocar(); else terminar();
    });
    interromper.current = null;
    return g === geracao.current;
  };

  // ---- microfone: escuta contínua ------------------------------------------

  const prepararMic = async () => {
    if (micDesligadoRef.current || micStream.current || !navigator.mediaDevices?.getUserMedia || !ctx.current) return;
    try {
      micStream.current = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      const an = ctx.current.createAnalyser();
      an.fftSize = 512;
      ctx.current.createMediaStreamSource(micStream.current).connect(an);
      analisadorMic.current = an;
    } catch { /* sem nível do microfone: o orb oscila sozinho */ }
  };

  const passarParaTexto = (msg) => {
    setAviso(msg);
    setModoTexto(true);
    escutando.current = false;
    pararEscuta();
    if (["ouvindo", "pausado"].includes(faseRef.current)) mudarFase("ouvindo");
    setTimeout(() => entrada.current?.focus(), 50);
  };

  const pararEscuta = () => {
    clearTimeout(vez.current.timer);
    vez.current = { final: "", parcial: "", timer: null };
    if (rec.current) { rec.current.onend = null; rec.current.abort?.(); rec.current = null; }
  };

  // Fim da vez da pessoa: entrega o que ela disse.
  const encerrarVez = () => {
    const dito = semEco(`${vez.current.final} ${vez.current.parcial}`.trim(), falaAtual.current);
    vez.current = { final: "", parcial: "", timer: null };
    if (dito) responder(dito);
  };

  const iniciarEscuta = () => {
    if (!SR || !escutando.current || rec.current || modoTextoRef.current || micDesligadoRef.current) return;
    const r = new SR();
    r.lang = "pt-BR"; r.continuous = true; r.interimResults = true; r.maxAlternatives = 1;
    r.onresult = (e) => {
      let final = "", parcial = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        if (e.results[i].isFinal) final += e.results[i][0].transcript; else parcial += e.results[i][0].transcript;
      }
      const v = vez.current;
      v.final = `${v.final} ${final}`.trim();
      v.parcial = parcial.trim();
      let dito = `${v.final} ${v.parcial}`.trim();
      if (!dito) return;

      const f = faseRef.current;
      const recente = Date.now() - fimDaFala.current < CARENCIA_POS_FALA;
      let palavras = (dito.match(/\S+/g) || []).length;

      // O microfone ouviu o próprio Rico (enquanto ele fala ou logo depois).
      // Se o SR capturou eco + resposta juntos ("quantos profissionais três"),
      // semEco preserva o que é da pessoa ("três") em vez de descartar tudo.
      if ((f === "falando" || recente) && pareceEco(dito, falaAtual.current, ECO_FALANDO)) {
        const restante = semEco(dito, falaAtual.current);
        if (restante && restante !== dito) {
          v.final = restante;
          v.parcial = "";
          dito = restante;
          palavras = (dito.match(/\S+/g) || []).length;
        } else {
          clearTimeout(v.timer);
          vez.current = { final: "", parcial: "", timer: null };
          return;
        }
      }
      if (f === "pausado" || f === "montando") return;
      // Pelo texto também: palavras que não são eco, enquanto ele fala, param o
      // Rico (o detector de volume costuma chegar antes).
      if (f === "falando") { if (palavras < PALAVRAS_PARA_INTERROMPER) return; interromperPorFala(); }
      // Ele ia responder e a pessoa continuou falando: junta e segue ouvindo.
      if (f === "pensando") interromperPorFala();
      if (faseRef.current !== "ouvindo") mudarFase("ouvindo");
      setOuvido(`${vez.current.final} ${vez.current.parcial}`.trim());
      clearTimeout(v.timer);
      // Resposta curta ("3", "sim", "Sorocaba"): o Rico responde logo.
      // Frase longa ou parada no meio: espera a pessoa terminar.
      const palavrasDitas = (dito.match(/\S+/g) || []).length;
      const espera = !v.parcial && palavrasDitas <= 5 && !fraseIncompleta(dito)
        ? PAUSA_RESPOSTA_COMPLETA
        : (v.parcial ? PAUSA_FIM_PARCIAL : PAUSA_FIM_FALA) + (fraseIncompleta(dito) ? PAUSA_EXTRA_INCOMPLETA : 0);
      v.timer = setTimeout(encerrarVez, espera);
    };
    r.onerror = (e) => {
      if (["not-allowed", "service-not-allowed", "audio-capture"].includes(e.error))
        passarParaTexto("Não consegui acessar o microfone. Libere o microfone no navegador ou continue digitando.");
    };
    // O navegador encerra a escuta de tempos em tempos: reabre na hora.
    r.onend = () => { rec.current = null; if (escutando.current) setTimeout(iniciarEscuta, 120); };
    rec.current = r;
    try { r.start(); } catch { rec.current = null; }
  };

  // ---- conversa ----------------------------------------------------------

  const depoisDeFalar = () => {
    if (faseRef.current === "falando" || faseRef.current === "conectando") mudarFase("ouvindo");
    if (modoTextoRef.current) setTimeout(() => entrada.current?.focus(), 50);
  };

  // Aplica o que o servidor respondeu (pergunta, opções, resumo final).
  const aplicar = (r) => {
    if (r.campanha) campanhaAcumulada.current = r.campanha;
    impedimentos.current = r.impedimentos || [];
    campo.current = r.pronto ? "ajuste" : "conversa";
    setLinhasResumo(r.pronto ? (r.resumo || null) : null);
    setChips((r.chips || []).map((c) => ({ rotulo: typeof c === "string" ? c : c.rotulo })));
    if (r.perguntasFeitas) setContador({ feitas: r.perguntasFeitas, limite: r.limitePerguntas || 10 });
  };

  const comecar = async (retomada = null) => {
    prepararAudio();
    const g = ++geracao.current;
    respostas.current = {};
    campo.current = "conversa";
    historico.current = [];
    campanhaAcumulada.current = {};
    setLinhasResumo(null); setOuvido(""); setAviso(""); setResultado(null); setContador(null);
    mudarFase("conectando");
    setChips(CHIPS_ABERTURA);
    escutando.current = !!SR && !modoTextoRef.current;
    await prepararMic();
    iniciarEscuta();
    if (retomada?.mensagem) aplicar(retomada);
    const pf = retomada?.mensagem ? `Vamos continuar de onde paramos. ${retomada.mensagem}` : primeiraFala();
    historico.current = [{ role: "assistant", content: pf }];
    if (!(await falar(pf)) || g !== geracao.current) return;
    depoisDeFalar();
  };

  const responder = async (dito, _patchDireto = null) => {
    if (ocupado.current || faseRef.current === "montando") return;
    // No resumo: "pode montar" confirma sem chamar a API.
    if (campo.current === "ajuste" && confirmaMontagem(dito)) return montar();
    ocupado.current = true;
    const g = geracao.current;
    const id = ++respostaId.current;
    ultimoDito.current = dito;
    pararFala();
    setOuvido(dito);
    setChips([]);
    mudarFase("pensando");

    // Adiciona mensagem da pessoa ao histórico
    historico.current = [...historico.current, { role: "user", content: dito }];

    let fala = "Pode continuar.";
    let resposta = null;

    try {
      const r = await fetch(`${API_URL}/api/jarvas/conversa`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mensagem: dito }),
      }).then((res) => res.json());

      if (g !== geracao.current || id !== respostaId.current) {
        if (id === respostaId.current) ocupado.current = false;
        return;
      }

      if (!r.error) {
        fala = String(r.mensagem || "Pode continuar.").slice(0, 500);
        resposta = r;
        historico.current = [...historico.current, { role: "assistant", content: fala }];
      } else {
        fala = r.error || "Desculpe, tive um problema. Pode repetir?";
      }
    } catch {
      if (g !== geracao.current || id !== respostaId.current) {
        if (id === respostaId.current) ocupado.current = false;
        return;
      }
      fala = "Desculpe, tive um problema técnico. Pode repetir?";
    }

    if (g !== geracao.current || id !== respostaId.current) {
      if (id === respostaId.current) ocupado.current = false;
      return;
    }

    if (resposta) aplicar(resposta);
    obterAudio(fala);
    ocupado.current = false;
    if (!(await falar(fala, () => id === respostaId.current))) return;
    depoisDeFalar();
  };

  const terminar = async (res, fala) => {
    setResultado(res);
    setOuvido("");
    setLinhasResumo(null);
    setChips([]);
    if (fala) await falar(fala);
    mudarFase("concluido");
  };

  // Publica pelas regras de sempre (validação, plano, saldo e reserva da verba).
  const publicar = async (registro) => {
    mudarFase("montando");
    setResultado(null);
    const r = await api(`/campaigns/${registro.id}/status`, { status: "ativa" });
    if (r?.ok) {
      fetch(`${API_URL}/api/jarvas/conversa`, { method: "DELETE", credentials: "include" }).catch(() => {});
      return terminar({ tipo: "publicada", campanha: { ...registro, status: "ativa" } }, "Sua campanha foi publicada com sucesso!");
    }
    // Sem saldo, a validação devolve só pendências de caixa: recarrega aqui mesmo.
    const soSaldo = !r?.acao && r?.pendencias?.length && r.pendencias.every((p) => /saldo/i.test(p));
    if (soSaldo) {
      const v = await api(`/campaigns/${registro.id}/check-verba`, {});
      if (v?.faltante > 0) r.faltante = v.faltante, r.acao = "adicionar-saldo";
    }
    if (r?.acao === "adicionar-saldo")
      return terminar({ tipo: "saldo", campanha: registro, faltante: r.faltante }, `Falta saldo para reservar a verba. Adicione ${dinheiro(r.faltante)} e publique por aqui mesmo.`);
    if (r?.acao === "escolher-plano")
      return terminar({ tipo: "plano", campanha: registro }, "Salvei como rascunho. Para publicar, ative um plano.");
    return terminar({ tipo: "rascunho", campanha: registro, motivo: (r?.pendencias || []).join("; ") || r?.error || "não foi possível publicar agora" }, "Salvei como rascunho.");
  };

  const montar = async () => {
    const g = geracao.current;
    setChips([]);
    campo.current = "fim";
    mudarFase("montando");
    escutando.current = false;
    pararEscuta();
    await falar("Publicando sua campanha.");
    if (g !== geracao.current) return;
    mudarFase("montando");
    const c = campanhaAcumulada.current;
    const criada = await api("/campaigns", c);
    if (g !== geracao.current) return;
    if (!criada?.id) return terminar({ tipo: "erro", motivo: criada?.error || "Não consegui salvar a campanha." }, "Não consegui salvar a campanha. Tente de novo.");
    const registro = { ...c, id: criada.id, companyId: emp.id, status: "rascunho", criadoEm: Date.now() };
    if (impedimentos.current.length)
      return terminar({ tipo: "rascunho", campanha: registro, motivo: impedimentos.current.join("; ") }, "Salvei como rascunho.");
    return publicar(registro);
  };

  // Recomeçar já abre a conversa nova com a pergunta inicial (o toque no
  // botão libera o áudio), sem parar na tela do orbe.
  const recomecar = async () => {
    const apagar = fetch(`${API_URL}/api/jarvas/conversa`, { method: "DELETE", credentials: "include" }).catch(() => {});
    setResultado(null); setContador(null);
    impedimentos.current = [];
    geracao.current++;
    escutando.current = false;
    ocupado.current = false;
    pararFala();
    pararEscuta();
    respostas.current = {};
    historico.current = [];
    campanhaAcumulada.current = {};
    campo.current = null;
    mudarFase("parado");
    setLegenda({ palavras: [], ate: 0 });
    setOuvido(""); setChips([]); setLinhasResumo(null); setTexto(""); setAviso("");
    prepararAudio();
    await apagar;
    if (faseRef.current === "parado") comecar();
  };

  // O orb abre a conversa e, depois, pausa e retoma.
  const tocarOrb = () => {
    const f = faseRef.current;
    if (f === "parado") return comecar();
    if (f === "pausado") {
      prepararAudio();
      escutando.current = !!SR && !modoTextoRef.current;
      mudarFase("ouvindo");
      iniciarEscuta();
      return;
    }
    if (f === "montando" || f === "concluido") return;
    pararFala();
    escutando.current = false;
    pararEscuta();
    mudarFase("pausado");
  };

  const enviarTexto = (e) => {
    e.preventDefault();
    const t = texto.trim();
    if (!t || ["parado", "montando"].includes(faseRef.current)) return;
    setTexto("");
    responder(t);
  };

  const escolherChip = (c) => {
    responder(c.rotulo);
  };

  const alternarTexto = () => {
    const vaiDigitar = !modoTexto;
    setModoTexto(vaiDigitar);
    modoTextoRef.current = vaiDigitar;
    setAviso("");
    if (vaiDigitar) { escutando.current = false; pararEscuta(); setTimeout(() => entrada.current?.focus(), 50); }
    else if (!["parado", "pausado", "montando"].includes(faseRef.current)) { escutando.current = true; iniciarEscuta(); }
  };

  // Desliga o microfone de verdade (o navegador para de indicar a captura); a
  // conversa segue pelos botões de resposta e pela caixa de texto.
  const alternarMic = async () => {
    const desligar = !micDesligadoRef.current;
    micDesligadoRef.current = desligar;
    setMicDesligado(desligar);
    if (desligar) {
      escutando.current = false;
      pararEscuta();
      micStream.current?.getTracks().forEach((t) => t.stop());
      micStream.current = null;
      analisadorMic.current = null;
      setTimeout(() => entrada.current?.focus(), 50);
      return;
    }
    await prepararMic();
    if (!modoTextoRef.current && !["parado", "pausado", "montando"].includes(faseRef.current)) {
      escutando.current = !!SR;
      iniciarEscuta();
    }
  };

  const ativo = !["parado", "montando", "concluido"].includes(fase) && !resultado;
  const digitando = modoTexto || micDesligado;

  return (
    <div className="cj">
      <style>{`
        .cj{display:flex;flex-direction:column;align-items:center;text-align:center;padding:8px 0 4px;gap:14px}
        .cj-orb{border:0;background:transparent;padding:10px;border-radius:50%;cursor:pointer;line-height:0;transition:transform .2s}
        .cj-orb:hover{transform:scale(1.02)}
        .cj-orb:focus-visible{outline:3px solid var(--ring,var(--brand));outline-offset:4px}
        .cj-status{font-size:12.5px;color:var(--muted);margin:0;min-height:18px;letter-spacing:.01em}
        .cj-legenda{font-size:clamp(18px,2.6vw,23px);line-height:1.45;font-weight:600;color:var(--ink);max-width:640px;margin:0;min-height:34px}
        .cj-legenda span{transition:opacity .18s}
        .cj-legenda span[data-dita="0"]{opacity:.28}
        .cj-voce{font-size:15px;color:var(--brand);font-weight:500;margin:0;max-width:560px;min-height:22px}
        .cj-chips{display:flex;flex-wrap:wrap;gap:8px;justify-content:center;max-width:640px}
        .cj-chips .vx-btn{min-height:44px;border-radius:var(--radius-pill,999px);font-size:13px}
        .cj-resumo{width:100%;max-width:520px;text-align:left;background:var(--surface);border:1px solid var(--border);border-radius:16px;padding:14px 16px}
        .cj-resumo dl{margin:0;display:grid;grid-template-columns:auto 1fr;gap:6px 16px;font-size:14px}
        .cj-resumo dt{color:var(--muted)}.cj-resumo dd{margin:0;font-weight:600;color:var(--ink)}
        .cj-texto{display:flex;gap:8px;width:100%;max-width:520px;padding:6px;border:1px solid var(--border);border-radius:var(--radius-pill,999px);background:var(--surface)}
        .cj-texto:focus-within{box-shadow:0 0 0 3px var(--ring)}
        .cj-texto input{flex:1;min-width:0;border:0;outline:0;background:transparent;font-size:15px;padding:0 12px;min-height:44px;color:var(--ink)}
        .cj-enviar{flex:none;width:44px;height:44px;border-radius:50%;border:0;background:var(--brand);color:#fff;display:flex;align-items:center;justify-content:center;cursor:pointer}
        .cj-enviar:disabled{opacity:.4;cursor:default}
        .cj-rodape{display:flex;gap:6px;flex-wrap:wrap;justify-content:center}
        .cj-rodape .vx-btn{min-height:44px}
      `}</style>

      <button type="button" className="cj-orb" onClick={tocarOrb} disabled={fase === "montando"}
        aria-label={fase === "parado" ? `Começar a conversa com a ${nome}` : fase === "pausado" ? "Continuar a conversa" : "Pausar a conversa"}>
        <ThinkingOrb state={ESTADO_ORB[fase]} size={tamanho} nivel={nivel} decorativo />
      </button>
      <p className="cj-status" aria-hidden="true">{digitando && fase === "ouvindo" ? "Sua vez · escreva abaixo" : STATUS[fase].replace("{nome}", nome)}</p>
      {contador && ativo && <p className="cj-status" style={{ fontVariantNumeric: "tabular-nums" }}>Pergunta {Math.min(contador.feitas, contador.limite)} de no máximo {contador.limite}</p>}

      {/* Indicador visual de microfone — aparece quando a IA está ouvindo */}
      {fase === "ouvindo" && !digitando && (
        <div aria-hidden="true" style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11.5, color: "var(--brand)" }}>
          <Mic size={12} />
          <span style={{ fontVariantNumeric: "tabular-nums" }}>Microfone ativo · fale normalmente</span>
          <span style={{ display: "inline-flex", gap: 2, alignItems: "flex-end", height: 14 }}>
            {[0.4, 0.7, 1, 0.7, 0.4].map((h, i) => (
              <span key={i} style={{
                width: 3, borderRadius: 2, background: "var(--brand)", opacity: 0.7 + i * 0.06,
                height: `${h * 14}px`, animation: `micBar${i % 3} 0.8s ease-in-out ${i * 0.1}s infinite alternate`
              }} />
            ))}
          </span>
          <style>{`
            @keyframes micBar0{from{transform:scaleY(.4)}to{transform:scaleY(1)}}
            @keyframes micBar1{from{transform:scaleY(.6)}to{transform:scaleY(1)}}
            @keyframes micBar2{from{transform:scaleY(.5)}to{transform:scaleY(.9)}}
          `}</style>
        </div>
      )}

      {legenda.palavras.length > 0 && (
        <p className="cj-legenda" aria-hidden="true">
          {legenda.palavras.map((p, i) => <span key={i} data-dita={i < legenda.ate ? "1" : "0"}>{p} </span>)}
        </p>
      )}
      <div className="vx-sr" aria-live="polite">{anuncio}</div>
      {ouvido && <p className="cj-voce"><span className="vx-sr">Você disse: </span>“{ouvido}”</p>}

      {chips.length > 0 && ativo && (
        <div className="cj-chips" role="group" aria-label="Respostas rápidas">
          {chips.map((c) => <button key={c.rotulo} type="button" className="vx-btn vx-btn-sm" onClick={() => escolherChip(c)}>{c.rotulo}</button>)}
        </div>
      )}

      {linhasResumo && (
        <div className="cj-resumo">
          <dl>{linhasResumo.map(([k, v]) => <div key={k} style={{ display: "contents" }}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
          <button type="button" className="vx-btn vx-btn-primary vx-btn-block" style={{ minHeight: 48, marginTop: 14 }}
            onClick={montar} disabled={fase === "montando"}>
            <Check size={15} /> Publicar campanha
          </button>
        </div>
      )}

      {resultado && (
        <div className="cj-resumo" role="status" aria-live="polite">
          {resultado.tipo === "publicada" && (<>
            <p style={{ margin: 0, display: "flex", gap: 8, alignItems: "center", fontWeight: 700, color: "var(--ink)", fontSize: 16 }}>
              <CheckCircle2 size={20} color="var(--green)" aria-hidden="true" /> Sua campanha foi publicada com sucesso!
            </p>
            <button type="button" className="vx-btn vx-btn-primary vx-btn-block" style={{ minHeight: 48, marginTop: 14 }} onClick={() => onAcompanhar?.(resultado.campanha)}>
              Acompanhar campanha
            </button>
          </>)}
          {resultado.tipo === "saldo" && (<>
            <p style={{ margin: "0 0 10px", fontWeight: 700, color: "var(--ink)" }}>Falta {dinheiro(resultado.faltante)} de saldo para reservar a verba.</p>
            <p className="vx-mut" style={{ margin: "0 0 12px", fontSize: 13 }}>A campanha já está salva. Adicione saldo e publique por aqui; o crédito entra quando o pagamento for confirmado.</p>
            {db && up ? <AbastecerCaixa emp={emp} db={db} up={up} aviso={avisoApp || (() => {})} /> : null}
            <button type="button" className="vx-btn vx-btn-primary vx-btn-block" style={{ minHeight: 48, marginTop: 12 }} onClick={() => publicar(resultado.campanha)}>
              Publicar agora
            </button>
            <button type="button" className="vx-btn vx-btn-block" style={{ minHeight: 44, marginTop: 8 }} onClick={() => onRascunho?.(resultado.campanha)}>
              Deixar como rascunho
            </button>
          </>)}
          {resultado.tipo === "plano" && (<>
            <p style={{ margin: "0 0 12px", fontWeight: 700, color: "var(--ink)" }}>Campanha salva como rascunho. Para publicar, ative um plano.</p>
            {irParaPlano && <button type="button" className="vx-btn vx-btn-primary vx-btn-block" style={{ minHeight: 48 }} onClick={irParaPlano}>Ver planos</button>}
            <button type="button" className="vx-btn vx-btn-block" style={{ minHeight: 44, marginTop: 8 }} onClick={() => onRascunho?.(resultado.campanha)}>Ver rascunho</button>
          </>)}
          {(resultado.tipo === "rascunho" || resultado.tipo === "erro") && (<>
            <p style={{ margin: "0 0 12px", fontWeight: 700, color: "var(--ink)" }}>
              {resultado.tipo === "erro" ? resultado.motivo : `Salvei como rascunho: ${resultado.motivo}.`}
            </p>
            {resultado.campanha && <button type="button" className="vx-btn vx-btn-block" style={{ minHeight: 44 }} onClick={() => onRascunho?.(resultado.campanha)}>Ver rascunho</button>}
          </>)}
        </div>
      )}

      {aviso && <p className="vx-onb-dica" role="status" style={{ margin: 0 }}>{aviso}</p>}

      {digitando && ativo && (
        <form className="cj-texto" onSubmit={enviarTexto}>
          <label htmlFor={`${id}-txt`} className="vx-sr">Responder à {nome} por escrito</label>
          <input id={`${id}-txt`} ref={entrada} value={texto} onChange={(e) => setTexto(e.target.value)} autoComplete="off"
            placeholder={campo.current === "ajuste" ? "Peça uma mudança ou diga \"pode publicar\"" : "Escreva sua resposta…"} />
          <button type="submit" className="cj-enviar" aria-label="Enviar" disabled={!texto.trim()}><Send size={17} /></button>
        </form>
      )}

      {fase !== "parado" && (
        <div className="cj-rodape">
          {SR && (
            <button type="button" className="vx-btn vx-btn-ghost vx-btn-sm" onClick={alternarTexto}>
              {modoTexto ? <><Mic size={14} /> Falar</> : <><Keyboard size={14} /> Prefiro digitar</>}
            </button>
          )}
          {ativo && (
            <button type="button" className="vx-btn vx-btn-ghost vx-btn-sm" onClick={tocarOrb}>
              {fase === "pausado" ? <><Mic size={14} /> Continuar</> : <><Pause size={14} /> Pausar</>}
            </button>
          )}
          <button type="button" className="vx-btn vx-btn-ghost vx-btn-sm" aria-pressed={mudo}
            onClick={() => { setMudo((m) => !m); if (!mudo) pararFala(); }}>
            {mudo ? <><VolumeX size={14} /> Som desligado</> : <><Volume2 size={14} /> Som ligado</>}
          </button>
          <button type="button" className="vx-btn vx-btn-ghost vx-btn-sm" onClick={recomecar} disabled={fase === "montando"}>
            <RotateCcw size={13} /> Recomeçar
          </button>
          {SR && (
            <button type="button" className="vx-btn vx-btn-ghost vx-btn-sm" aria-pressed={micDesligado}
              onClick={alternarMic} disabled={fase === "montando"}>
              {micDesligado ? <><MicOff size={14} /> Microfone desligado</> : <><Mic size={14} /> Microfone ligado</>}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
