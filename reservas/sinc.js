// Reservas iguais em todos os dispositivos (v2.8.0.0). Arquivo do GarageSpot: o Reserva de Garagem continua igual.
// Cada gravação feita aqui (PDF importado, ajuste, telefone, reserva manual, mensagem) vai para a garagem, que a leva ao
// servidor; o que chega dos outros entra pelo MESMO caminho da importação. Vale sempre o mais novo: nos PDFs, a emissão mais
// recente; no resto, a última alteração. Cada dispositivo escreve só nos registros DELE, então dois nunca se atropelam.
(function () {
  'use strict';
  var pai = null;
  try { if (window.parent !== window && window.parent.gsResGravar) pai = window.parent; } catch (e) { pai = null; }
  if (!pai) return;
  var LS = 'garagem_sinc_vistos', vistos = {}, aplicando = false, limpando = false, pronto = false, tLay = 0, fila = Promise.resolve();
  try { vistos = JSON.parse(localStorage.getItem(LS) || '{}') || {}; } catch (e) {}
  function guardarVistos() { try { localStorage.setItem(LS, JSON.stringify(vistos)); } catch (e) {} }
  function enviar(tipo, id, t, v) {
    if (aplicando) return;
    vistos[tipo + '|' + id] = t; guardarVistos();
    try { pai.gsResGravar(tipo, String(id), t, v === undefined ? null : v); } catch (e) { console.warn('[sinc] enviar', e && e.message); }
    if (tipo === 'aj' || tipo === 'mn' || tipo === 'pdf') enviarLayout();
  }
  // o desenho do mapa (quem está em qual linha) só é enviado por quem AGIU; quem recebe adota, e não devolve
  function enviarLayout() {
    if (aplicando || !pronto) return;
    clearTimeout(tLay);
    tLay = setTimeout(function () { if (layoutCongelado && Object.keys(layoutCongelado).length) enviar('ly', 'mapa', Date.now(), layoutCongelado); }, 1200);
  }
  var chaveEnvio = function (r) { return [r.nro, r.dataHora, r.tipo || ''].join('~'); };
  var TIPOS = { // store → [tipo, id, hora natural do registro]
    ajustes: ['aj', function (r) { return r.nro; }, function (r) { return r.atualizadoEm; }],
    contatos: ['ct', function (r) { return r.nro; }, function (r) { return r.atualizadoEm; }],
    reservasManuais: ['mn', function (r) { return r.id; }, function (r) { return r.criadoEm; }],
    envios: ['ev', chaveEnvio, function (r) { return Date.parse(r.dataHora); }],
    gestao: ['ge', function () { return 'config'; }, function () { return 1; }]
  };
  function ehPadrao(g) { try { return JSON.stringify(gestaoNormalizar(g)) === JSON.stringify(gestaoNormalizar(gestaoDefault())); } catch (e) { return false; } }
  function sairam(store, l, agora) {
    var T = TIPOS[store]; if (!T || aplicando || limpando) return;
    l.forEach(function (r) {
      if (!r || (store === 'gestao' && ehPadrao(r))) return;
      var n = +T[2](r); enviar(T[0], T[1](r), agora || store === 'gestao' || !n ? Date.now() : n, r);
    });
  }
  async function enviarDoc(qual) {
    var res = qual === 'res', info = res ? uploadInfo : uploadInfoHosp; if (aplicando || !info) return;
    var l = (await dbGetAll(res ? 'reservas' : 'hospedados')).filter(function (r) { return r && r.ativo !== false; }).map(function (r) {
      var o = {}; Object.keys(r).forEach(function (k) { if (k !== 'ativo' && k !== 'ultimoPDF' && k[0] !== '_' && r[k] !== '' && r[k] != null && r[k] !== false) o[k] = r[k]; }); return o;
    });
    var im = Date.now(); enviar('pdf', qual, info.emissaoMs || im, { im: im, info: info, l: l });
  }

  window.gsSincEncaixar = function () {
    setTimeout(comecar, 0);
    var put = dbPut, many = dbPutMany, del = dbDelete, clear = dbClear, limpar = limparInformacoes, reenc = pedirReencaixe, iR = salvarUploadInfo, iH = salvarUploadInfoHosp;
    dbPut = function (s, o) { return put(s, o).then(function (x) { sairam(s, [o]); return x; }); };
    dbPutMany = function (s, a) { return many(s, a).then(function (x) { sairam(s, a, true); return x; }); };
    dbDelete = function (s, k) { return del(s, k).then(function (x) { if (TIPOS[s] && s !== 'envios' && !aplicando && !limpando) enviar(TIPOS[s][0], k, Date.now(), null); return x; }); };
    dbClear = async function (s) {
      var T = TIPOS[s], l = T && s !== 'envios' && !aplicando && !limpando ? await dbGetAll(s) : [];
      var x = await clear(s); l.forEach(function (r) { enviar(T[0], T[1](r), Date.now(), null); }); return x;
    };
    // quem recebe o PDF não refaz o encaixe: adota o desenho de quem importou
    pedirReencaixe = function (m) { if (!aplicando) reenc(m); };
    limparInformacoes = async function () { if (aplicando) return limpar(); limpando = true; try { await limpar(); } finally { limpando = false; } enviar('lz', 'tudo', Date.now(), 1); };
    // (o que chega de outro dispositivo passa por aqui com `aplicando` ligado: não é devolvido)
    salvarUploadInfo = function (i) { iR(i); if (!aplicando) fila = fila.then(function () { return enviarDoc('res'); }).catch(function (e) { console.warn('[sinc]', e && e.message); }); };
    salvarUploadInfoHosp = function (i) { iH(i); if (!aplicando) fila = fila.then(function () { return enviarDoc('hosp'); }).catch(function (e) { console.warn('[sinc]', e && e.message); }); };
  };

  // o que já existia aqui antes de os dispositivos conversarem
  async function semear() {
    for (var s in TIPOS) {
      var T = TIPOS[s], l = await dbGetAll(s);
      sairam(s, l.filter(function (r) { return r && vistos[T[0] + '|' + T[1](r)] === undefined && !(s === 'ajustes' && String(r.nro).indexOf('EXC:reencaixe') === 0); }));
    }
    if (uploadInfo && vistos['pdf|res'] === undefined) await enviarDoc('res');
    if (uploadInfoHosp && vistos['pdf|hosp'] === undefined) await enviarDoc('hosp');
  }
  async function aplicar() {
    var M = pai.gsResEfetivo(), mudou = false, lz = (M['lz|tudo'] || {}).t || 0;
    var novo = function (k) { var r = M[k]; return r && r.t > (vistos[k] || 0) ? r : null; };
    aplicando = true;
    try {
      if (novo('lz|tudo')) { await limparInformacoes(); vistos['lz|tudo'] = lz; mudou = true; }
      for (const qual of ['res', 'hosp']) {
        var r = M['pdf|' + qual], info = qual === 'res' ? uploadInfo : uploadInfoHosp;
        if (!r || !r.v || r.v.im <= lz || (info && r.t <= (info.emissaoMs || vistos['pdf|' + qual] || 0))) continue;
        var datas = r.v.l.map(function (x) { return Object.assign({ hospedeDetalhe: '', nroOTA: '', obs: '', apto: '-', origem: '' }, x, { entrada: new Date(x.entrada), saida: new Date(x.saida) }); });
        document.getElementById('empty-state').style.display = 'none';
        if (qual === 'res') { await importarPDF(datas); salvarUploadInfo(r.v.info); } else { await importarComandas(datas); salvarUploadInfoHosp(r.v.info); }
        vistos['pdf|' + qual] = r.t; mudou = true;
      }
      var contatos = null, manuais = false, envios = null;
      for (const k of Object.keys(M)) {
        var x = M[k], tp = k.slice(0, 2), id = k.slice(3); if (!x || x.t <= lz && (tp === 'aj' || tp === 'mn' || tp === 'ly')) continue;
        if (tp === 'aj') {
          var a = ajustesMap[id], tl = Math.max(vistos[k] || 0, (a && a.atualizadoEm) || 0), maisLog = x.v && a && (x.v.historico || []).length > (a.historico || []).length;
          if (x.t <= tl && !(x.t === tl && maisLog)) continue;
          if (x.v) { _gravarNaMemoria(x.v); await dbPut('ajustes', x.v); } else { delete ajustesMap[id]; await dbDelete('ajustes', id); }
        } else if (x.t <= (vistos[k] || 0)) continue;
        else if (tp === 'ct') {
          if (!contatos) { contatos = {}; (await dbGetAll('contatos')).forEach(function (c) { contatos[c.nro] = c; }); }
          if (contatos[id] && contatos[id].atualizadoEm > x.t) continue;
          if (x.v) { await dbPut('contatos', x.v); contatosMap[id] = { telefone: x.v.telefone || '', telefoneStatus: x.v.telefoneStatus || 'pendente' }; } else { await dbDelete('contatos', id); delete contatosMap[id]; }
        } else if (tp === 'mn') { if (x.v) await dbPut('reservasManuais', x.v); else await dbDelete('reservasManuais', id); manuais = true; }
        else if (tp === 'ev') {
          if (!envios) { envios = {}; (await dbGetAll('envios')).forEach(function (e) { envios[chaveEnvio(e)] = 1; }); }
          if (x.v && !envios[id]) { var e2 = Object.assign({}, x.v); delete e2.id; await dbPut('envios', e2); }
        } else if (tp === 'ge') { if (x.v) { gestaoConfig = gestaoNormalizar(x.v); await dbPut('gestao', gestaoConfig); } }
        else if (tp === 'ly') { if (x.v) { layoutCongelado = Object.assign({}, x.v); salvarLayout(); } }
        else continue;
        vistos[k] = x.t; mudou = true;
      }
      if (manuais) { await carregarReservasManuais(); await reconciliarManuaisComPDF(); }
      if (envios) await carregarEnvios();
      if (mudou) {
        guardarVistos(); anexarTelefones();
        if (todasReservas.length || todosHospedados.length || reservasManuais.length) atualizarTudo();
        try { if (abaAtual === 'gestao') renderGestao(); } catch (e) {}
        await _filaReencaixe;
      }
    } finally { aplicando = false; }
    return mudou;
  }
  // chamada pela garagem quando chega algo dos outros dispositivos; com uma janela aberta aqui, espera fechar
  window.gsSincReceber = function () {
    fila = fila.then(async function () {
      while (window.gsResOcupado && window.gsResOcupado()) await new Promise(function (ok) { setTimeout(ok, 1500); });
      return aplicar();
    }).catch(function (e) { console.warn('[sinc] receber', e && e.message); });
    return fila;
  };
  function comecar() {   // depois do init() dele
    Promise.resolve(window.__appReady).then(async function () {
      if (!dbOk) return;                     // sem banco neste navegador: segue só com o que está na tela
      if (!todasReservas.length && !todosHospedados.length && !uploadInfo && !uploadInfoHosp && Object.keys(vistos).length) vistos = {};   // o banco foi limpo por fora
      await semear(); pronto = true; await window.gsSincReceber();
      window.gsSincPronto = true; try { pai.gsResQuadroPronto(); } catch (e) {}
    }).catch(function (e) { console.warn('[sinc]', e && e.message); });
  }
})();
