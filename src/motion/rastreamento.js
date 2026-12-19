/* Revisô · rastreamento da página de vendas (somente landing pública; nunca carregado em /app/).
   1. Captura e preserva UTMs e fbclid na sessão como reserva.
   2. Coopera com o script da Deu ROI (pxt8wcxujatqfx97y562uhsg.js), que gerencia o Pixel da Meta
      (1050075914021921) no navegador + API de Conversões com o mesmo eventID (sem conflito dup=1)
      e carimba drid/utm_id/utm_term nos links de checkout.
      IMPORTANTE: nunca chamar window.drutm.stamp() ou window.drpx.stamp() em timers/pointerdown,
      pois eles disparam InitiateCheckout internamente via icCode().
   3. Complementa parâmetros de origem faltantes (sem sobrescrever o carimbo da Deu ROI) e aplica
      uma pausa breve (250 ms) no clique normal do botão de compra na mesma aba para garantir que
      o disparo do Pixel no navegador termine antes da troca de página para a Wiapy. */

const CHAVE_STORAGE = 'reviso_origem_v1';
const PARAMS_ORIGEM = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'fbclid', 'src', 'sck'];
const ATRASO_NAVEGACAO_MS = 250;

function lerCookie(nome) {
  try {
    const m = document.cookie.match(new RegExp('(?:^|; )' + nome.replace(/[.$?*|{}()[\]\\/+^]/g, '\\$&') + '=([^;]*)'));
    return m ? decodeURIComponent(m[1]) : '';
  } catch {
    return '';
  }
}

function coletarOrigem() {
  let salvo = {};
  try {
    salvo = JSON.parse(sessionStorage.getItem(CHAVE_STORAGE) || '{}') || {};
  } catch {
    salvo = {};
  }
  const atual = new URLSearchParams(location.search);
  let mudou = false;
  for (const k of PARAMS_ORIGEM) {
    const v = atual.get(k);
    if (v && v !== 'direto') {
      salvo[k] = v;
      mudou = true;
    }
  }
  if (mudou) {
    try {
      sessionStorage.setItem(CHAVE_STORAGE, JSON.stringify(salvo));
    } catch {}
  }
  return salvo;
}

function obterFbc(origem) {
  const cookieFbc = lerCookie('_fbc');
  if (cookieFbc) return cookieFbc;
  if (origem.fbclid) return `fb.1.${Date.now()}.${origem.fbclid}`;
  return '';
}

export function carimbarUrlCheckout(urlAtual, origem) {
  try {
    const u = new URL(urlAtual, location.origin);
    for (const k of PARAMS_ORIGEM) {
      const atual = u.searchParams.get(k);
      if (origem[k] && (!atual || atual === 'direto')) {
        u.searchParams.set(k, origem[k]);
      }
    }
    const fbc = obterFbc(origem);
    if (fbc && !u.searchParams.has('fbclick')) {
      u.searchParams.set('fbclick', fbc);
    }
    const fbp = lerCookie('_fbp');
    if (fbp && !u.searchParams.has('fbp')) {
      u.searchParams.set('fbp', fbp);
    }
    return u.toString();
  } catch {
    return urlAtual;
  }
}

function cliqueMesmaAba(e, link) {
  if (e.defaultPrevented) return false;
  if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return false;
  const alvo = (link.getAttribute('target') || '').trim().toLowerCase();
  return !alvo || alvo === '_self';
}

export function ligarRastreamento() {
  coletarOrigem();
  const botoes = Array.from(document.querySelectorAll('a[href*="pay.wiapy.com"]'));

  const complementar = (a) => {
    const o = coletarOrigem();
    const atual = a.getAttribute('href') || '';
    if (!atual) return '';
    const carimbada = carimbarUrlCheckout(atual, o);
    if (carimbada && carimbada !== atual) {
      a.setAttribute('href', carimbada);
    }
    return carimbada || atual;
  };

  const limparTrava = () => {
    botoes.forEach((a) => {
      delete a.dataset.navegando;
    });
  };
  window.addEventListener('pageshow', limparTrava);

  // Carimbo complementar leve (sem acionar drutm.stamp para nunca gerar InitiateCheckout falso)
  botoes.forEach(complementar);
  setTimeout(() => botoes.forEach(complementar), 1500);
  setTimeout(() => botoes.forEach(complementar), 3200);

  // No clique: Deu ROI já rodou na fase de captura (carimbou drid/utm_term e disparou Pixel + CAPI);
  // aqui preservamos tudo, complementamos se faltar algo e seguramos 250 ms para o Pixel fechar o envio.
  botoes.forEach((a) => {
    a.addEventListener('click', (e) => {
      const destino = complementar(a) || a.href;
      if (!destino || !cliqueMesmaAba(e, a)) return;

      e.preventDefault();
      if (a.dataset.navegando === '1') return;
      a.dataset.navegando = '1';

      setTimeout(() => {
        delete a.dataset.navegando;
        window.location.assign(destino);
      }, ATRASO_NAVEGACAO_MS);
    });
  });
}
