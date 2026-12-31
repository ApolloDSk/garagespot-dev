// Ponte Reservas ↔ garagem (v2.7.0.0). Arquivo do GarageSpot: o Reserva de Garagem continua igual; aqui só se EMBRULHAM
// três funções dele. A garagem manda: check-in feito lá aparece aqui como HOSPEDADO; check-out feito lá tira daqui.
// Nada é gravado sobre o PDF: o vínculo é lido das hospedagens da garagem a cada cálculo do mapa.
(function () {
  'use strict';
  var pai = null;
  try { if (window.parent !== window && window.parent.gsReservasVinculos) pai = window.parent; } catch (e) { pai = null; }
  if (!pai) return;                       // aberto fora do GarageSpot: nada muda
  var calculando = false, DIA = 864e5, cacheHG = {}, ultimaSig = null, ultimaPub = '';

  function vinculos() { try { return pai.gsReservasVinculos() || []; } catch (e) { return []; } }
  function dia(iso) { var p = String(iso || '').split('-'); return p.length === 3 ? new Date(+p[0], +p[1] - 1, +p[2]) : null; }
  function iso(d) { return isoDataChave(d); }
  // o check-in da garagem caiu DENTRO da estadia? (no dia da troca, o hóspede que sai e o que chega nunca se confundem)
  function apN(a) { a = String(a == null ? '' : a).trim(); return /^\d+$/.test(a) ? String(+a) : a.toLowerCase(); }   // "003" e "3" são o mesmo apto
  function estadia(x, v) { var e = dia(v.entrada); return !!(e && x.apto && x.apto !== '-' && apN(x.apto) === apN(v.apto) && x.entrada <= e && x.saida > e); }

  function limpar(r) {
    if (!r._gsOrig) return;
    var o = r._gsOrig; delete r._gsOrig; delete r._gs; delete r.ehHospedado;
    ['garagem', 'garagemOrig', 'tipoVeiculo', 'semGaragemPDF', 'grandeEscrito'].forEach(function (k) { if (o[k] === undefined) delete r[k]; else r[k] = o[k]; });
  }
  function hospedar(r, v) {
    var c = classeTamanho(r);
    r._gsOrig = { garagem: r.garagem, garagemOrig: r.garagemOrig, tipoVeiculo: r.tipoVeiculo, semGaragemPDF: r.semGaragemPDF, grandeEscrito: r.grandeEscrito };
    r._gs = v; r.semGaragemPDF = false;
    // carro em garagem de fora não muda o mapa: na hora de repartir as vagas a reserva vale o que já valia
    r.ehHospedado = !(v.fora && calculando);
    r.grandeEscrito = carroGrande(r) || textoCarroGrande(v.veic);   // o modelo do carro que chegou também diz o tamanho
    r.tipoVeiculo = c === 'm' ? 'moto' : 'P';
    if (r.garagem === 'amarelo') r.garagem = garagemDeTipoVeiculo(r.tipoVeiculo);
    if (r.garagemOrig === 'amarelo') r.garagemOrig = garagemDeTipoVeiculo(r.tipoVeiculo);
  }
  function daReserva(lista, v) {
    if (!v.res) return null;
    var id = String(v.res.id || ''), nro = String(v.res.nro || ''), idx = (v.res.idx | 0) || 1;
    return lista.find(function (r) { return !r._gs && String(r.id) === id; }) ||
      (nro && !/^AUTO/.test(nro) ? lista.find(function (r) { return !r._gs && String(r.nro) === nro && ((r.vagaIdx | 0) || 1) === idx; }) : null) || null;
  }
  // hóspede na garagem que não veio de reserva nenhuma (walk-in)
  function semReserva(v) {
    var k = JSON.stringify(v);
    if (cacheHG[v.gs] && cacheHG[v.gs].k === k) return cacheHG[v.gs].o;
    var e = dia(v.entrada), s = dia(v.saida);
    if (!s || s <= e) s = new Date(+e + DIA + 36e5 * 2), s.setHours(0, 0, 0, 0);
    var o = { id: 'GS:' + v.gs, nro: v.gs, nroOTA: '', nomeCompleto: v.nome || 'Hóspede', hospedeDetalhe: '', entrada: e, saida: s, apto: v.apto || '-',
      garagem: garagemDeTipoVeiculo('P'), grandeEscrito: textoCarroGrande(v.veic), origem: 'Walk-in', canal: '', obs: '', ehGrupo: false, ehMultiplo: false, ehHospedado: true, tipoVeiculo: 'P',
      vagaIdx: 1, totalVeiculos: 1, _gs: v, _walkin: true };
    cacheHG[v.gs] = { k: k, o: o };
    return o;
  }

  // base = reservas (PDF + manuais) · hosp = comandas do PDF · devolve o conjunto que o mapa usa
  function juntar(base, hosp, vs, emissaoHosp) {
    base.forEach(limpar); hosp.forEach(function (h) { delete h._gs; });
    var ativos = vs.filter(function (v) { return !v.saiu; }), sairam = vs.filter(function (v) { return v.saiu; });
    var tirar = new Set();
    sairam.forEach(function (v) {
      // a comanda só é desmentida se for MAIS ANTIGA que o check-out
      var h = emissaoHosp && v.saiu > emissaoHosp ? hosp.find(function (x) { return !tirar.has(x) && estadia(x, v); }) : null;
      if (h) tirar.add(h);
      var r = daReserva(base.filter(function (x) { return !tirar.has(x); }), v) ||
        (v.res ? null : base.find(function (x) { return !tirar.has(x) && estadia(x, v); }));
      if (r) tirar.add(r);
    });
    var hs = hosp.filter(function (h) { return !tirar.has(h); });
    var rs = dedupeReservasHospedados(base.filter(function (r) { return !tirar.has(r); }), hs), extras = [];
    var resto = [];
    ativos.forEach(function (v) { var r = daReserva(rs, v); if (r) hospedar(r, v); else resto.push(v); });
    resto.forEach(function (v) {
      var h = hs.find(function (x) { return !x._gs && estadia(x, v); });
      if (h) { h._gs = v; if (textoCarroGrande(v.veic)) h.grandeEscrito = true; return; }
      var r = rs.find(function (x) { return !x._gs && estadia(x, v); });
      if (r) hospedar(r, v); else if (dia(v.entrada) && !v.fora) extras.push(semReserva(v));
    });
    return rs.concat(hs, extras);
  }

  // autorização da recepção para receber um carro em overbooking (fica no histórico da reserva)
  function autorizacao(r) {
    var aj = resolverAjuste(r, ajustesMap), ev = ((aj && aj.historico) || []).filter(function (x) { return x && /^checkin_(autorizado|desautorizado)$/.test(x.tipo); }).pop();
    return ev && ev.tipo === 'checkin_autorizado' ? { quem: ev.funcionario, em: ev.dataHora } : null;
  }
  function resumo(rC, aloc) {
    var hoje = new Date(); hoje.setHours(0, 0, 0, 0);
    var de = +hoje - 3 * DIA, ate = +hoje + 45 * DIA, over = new Set(), sem = new Set(aloc.semGaragem || []);
    (aloc.overflow || []).forEach(function (x) { if (x._motoSlot) { over.add(x.res1); if (x.res2) over.add(x.res2); } else over.add(x); });
    var itens = [];
    rC.forEach(function (r) {
      if (+r.entrada < de || +r.entrada > ate) return;
      var nu = null, fora = sem.has(r);
      if (fora) {
        var aj = resolverAjuste(r, ajustesMap), ev = ((aj && aj.historico) || []).filter(function (x) { return x && x.tipo === 'garagem_nao_usa'; }).pop();
        if (!ev || !aj || aj.statusManual !== 'sem_garagem' || !aj.ultimaAlteracao || aj.ultimaAlteracao.dataHora !== ev.dataHora) return; // sem garagem pela recepção/PDF
        nu = { motivo: ev.motivo, quem: ev.funcionario, em: ev.dataHora };
      }
      if (r.ehHospedado && !r._gs && +r.entrada !== +hoje) return;
      itens.push({ id: chaveCarro(r), nro: String(r.nro), idx: (r.vagaIdx | 0) || 1, nome: formatarNomeProprio(r.nomeCompleto), apto: r.apto === '-' ? '' : String(r.apto || ''),
        e: iso(r.entrada), s: iso(r.saida), tipo: classeTamanho(r) === 'm' ? 'm' : 'p', grande: carroGrande(r), aut: autorizacao(r), st: r._statusEfetivo === 'aguardando' ? 'aguardando' : 'confirmado', over: over.has(r) && !r.ehHospedado,
        seq: r._carroSeq || 1, tot: r._carroTotal || 1, orig: r.canalOTA || r.origem || '', hosp: !!r.ehHospedado, nu: nu });
    });
    return { v: 1, res: uploadInfo ? { nome: uploadInfo.nomeArquivo || '', em: uploadInfo.emissaoMs || null } : null,
      hosp: uploadInfoHosp ? { nome: uploadInfoHosp.nomeArquivo || '', em: uploadInfoHosp.emissaoMs || null } : null,
      com: todosHospedados.map(function (h) { return { id: h.id, apto: h.apto === '-' ? '' : String(h.apto || ''), nome: formatarNomeProprio(h.nomeCompleto), e: iso(h.entrada), s: iso(h.saida), moto: (h._gsOrig ? h._gsOrig.tipoVeiculo : h.tipoVeiculo) === 'moto', idx: h.vagaIdx || 1 }; }), itens: itens };
  }
  // aviso só para quem mexe nas reservas: dias com mais carros grandes do que cabem
  var LIMITE_GRANDES = 14;
  function avisoGrandes(rC, sem) {
    var alvo = document.getElementById('counters'), el = document.getElementById('aviso-grandes'); if (!alvo) return;
    if (!el) { el = document.createElement('div'); el.id = 'aviso-grandes'; el.className = 'aviso-grandes'; alvo.after(el); }
    var fora = new Set(sem || []), hoje = new Date(); hoje.setHours(0, 0, 0, 0);
    var l = diasGrandesAcima(rC.filter(function (r) { return !fora.has(r); }), LIMITE_GRANDES, hoje, 60), faixas = [];
    l.forEach(function (x) { var u = faixas[faixas.length - 1]; if (u && +x.dia - +u.b <= DIA + 36e5) { u.b = x.dia; u.q = Math.max(u.q, x.qtd); } else faixas.push({ a: x.dia, b: x.dia, q: x.qtd }); });
    var dm = function (d) { return iso(d).slice(8) + '/' + iso(d).slice(5, 7); };
    el.style.display = faixas.length ? '' : 'none';
    el.innerHTML = faixas.length ? '<b>' + faixas.slice(0, 3).map(function (f) { return +f.a === +f.b ? f.q + ' carros grandes em ' + dm(f.a) : 'Até ' + f.q + ' carros grandes de ' + dm(f.a) + ' a ' + dm(f.b); }).join('; ') + (faixas.length > 3 ? '; e em outras datas' : '') + '.</b> O limite é ' + LIMITE_GRANDES + '. Verifique antes de confirmar mais um.' : '';
  }
  function publicar(r) {
    try { avisoGrandes(r.rC, r.aloc && r.aloc.semGaragem); } catch (e) { console.warn('aviso de carros grandes', e && e.message); }
    try { var t = JSON.stringify(resumo(r.rC, r.aloc)); if (t === ultimaPub) return; ultimaPub = t; pai.gsReservasReceber(t); }
    catch (e) { console.warn('publicar reservas falhou', e); }
  }

  // chamado pelo index.html imediatamente antes do init() dele
  window.gsEncaixar = function () {
    var _calc = computarAlocacao, _det = abrirDetalheReserva, _infoR = salvarUploadInfo, _infoH = salvarUploadInfoHosp;
    var ultimo = null;
    // v2.8.0.0 — 37 vagas iguais. Posições guardadas antes (pequenas, grandes, extras) valem no mesmo lugar da lista nova.
    ativarConjuntoUnico(37);
    var _lay = carregarLayout, _ajs = carregarAjustes;
    carregarLayout = function () { _lay(); Object.keys(layoutCongelado || {}).forEach(function (k) { var x = layoutCongelado[k]; if (x && x.v) x.v = vagaNoConjunto(x.v); else layoutCongelado[k] = vagaNoConjunto(x); }); };
    carregarAjustes = async function () { await _ajs(); Object.keys(ajustesMap).forEach(function (k) { ajustesMap[k].vagaIdManual = vagaNoConjunto(ajustesMap[k].vagaIdManual); }); };
    var cp = document.getElementById('cnt-pequeno'), cg = document.getElementById('cnt-grande');
    if (cp) cp.parentNode.querySelector('.clabel').textContent = '/37 vagas'; if (cg) cg.parentNode.style.display = 'none';
    conjuntoCompleto = function () {
      var base = todasReservas.concat(dedupManuaisComPDF(reservasManuais, todasReservas));
      if (!base.length && !todosHospedados.length) return [];
      return juntar(base, todosHospedados, vinculos(), uploadInfoHosp && uploadInfoHosp.emissaoMs);
    };
    computarAlocacao = function () {
      ultimaSig = JSON.stringify(vinculos());
      // quem já fez check-in na garagem não é mais "aguardando" nem "sem garagem": o status manual antigo só fica de lado
      var guardados = {};
      conjuntoCompleto().forEach(function (r) {
        if (!r._gs) return;
        var k = ajustesMap[chaveCarro(r)] ? chaveCarro(r) : ((r.vagaIdx || 1) === 1 ? String(r.nro) : ''), a = k && ajustesMap[k];
        if (a && a.statusManual != null) { guardados[k] = a.statusManual; a.statusManual = null; }
      });
      calculando = true;
      try { ultimo = _calc(); }
      finally { calculando = false; Object.keys(guardados).forEach(function (k) { if (ajustesMap[k] && ajustesMap[k].statusManual == null) ajustesMap[k].statusManual = guardados[k]; }); }
      ultimo.rC.forEach(function (r) { if (r._gs && r._gs.fora) r.ehHospedado = true; });
      publicar(ultimo);
      return ultimo;
    };
    // nome e data da listagem são gravados DEPOIS do cálculo: publica de novo com eles
    salvarUploadInfo = function (i) { _infoR(i); if (ultimo) publicar(ultimo); };
    salvarUploadInfoHosp = function (i) { _infoH(i); if (todasReservas.length || todosHospedados.length) atualizarTudo(); };
    abrirDetalheReserva = function (res) {
      _det(res);
      var corpo = document.getElementById('detalhe-corpo'), acoes = document.getElementById('detalhe-acoes');
      if (res._gs) {
        corpo.querySelectorAll('.tt-row').forEach(function (l) {
          var k = l.querySelector('.tt-key'), v = l.querySelector('.tt-val'); if (!k || !v) return;
          if (k.textContent === 'Status') v.textContent = 'Hospedado (quem controla é a garagem)';
          if (k.textContent === 'Origem' && /Comanda/.test(v.textContent)) {
            v.textContent = 'Check-in na garagem · ' + res._gs.gs;
            var n = document.createElement('div'); n.className = 'tt-row'; n.id = 'detalhe-garagem';
            n.innerHTML = '<span class="tt-key">Na garagem</span><span class="tt-val"></span>';
            n.lastChild.textContent = [res._gs.lugar, res._gs.veic].filter(Boolean).join(' · ');
            l.after(n);
          }
        });
        return;
      }
      if (res.ehHospedado || res._semGaragem) return;
      var hoje = isoDataChave(new Date()), aut = res._over ? autorizacao(res) : null, id = chaveCarro(res);
      var botao = function (idB, tx, fn, sec) {
        var b = document.createElement('button'); b.className = 'btn ' + (sec ? 'btn-ghost' : 'btn-primary'); b.id = idB; b.textContent = tx; b.onclick = fn;
        if (!sec) acoes.querySelectorAll('.btn-primary').forEach(function (x) { x.classList.remove('btn-primary'); x.classList.add('btn-ghost'); });
        acoes.insertBefore(b, acoes.firstChild);
      };
      if (res._over) {
        // o status de uma reserva sem vaga é Overbooking; o seletor continua servindo para mudar
        var op = corpo.querySelector('select.status-sel option[value="confirmado"]'); if (op && op.selected) op.textContent = 'Overbooking';
        var linha = document.createElement('div'); linha.className = 'tt-row'; linha.id = 'detalhe-autorizacao';
        linha.innerHTML = '<span class="tt-key">Autorização</span><span class="tt-val"></span>';
        linha.lastChild.textContent = aut ? aut.quem + ' · ' + fmtDataHora(Date.parse(aut.em)) : 'Pendente';
        var sel = corpo.querySelector('select.status-sel'), ls = sel && sel.closest('.tt-row'); if (ls) ls.after(linha); else corpo.insertBefore(linha, document.getElementById('detalhe-prancheta'));
        if (aut) botao('detalhe-desautorizar', 'Retirar autorização', function () { fecharDetalhe(); pai.gsReservaAutorizar(id, false); }, true);
        else { botao('detalhe-autorizar', 'Autorizar check-in', function () { fecharDetalhe(); pai.gsReservaAutorizar(id, true); }); return; }
      }
      if (isoDataChave(res.entrada) === hoje) botao('detalhe-checkin', 'Fazer check-in', function () { fecharDetalhe(); pai.gsReservaAbrir(id); });
    };
    if (window.gsSincEncaixar) window.gsSincEncaixar();
    // sem nada importado aqui, a garagem também fica sabendo
    setTimeout(function () { Promise.resolve(window.__appReady).then(function () { avisos(); if (!ultimo) publicar({ rC: [], aloc: {} }); }); }, 0);
  };

  // respostas da garagem que a recepção precisa verificar (uma faixa no alto; a lista abre na janela do app)
  function avisos() {
    var n = 0; try { n = pai.gsAvisosRecepcao().length; } catch (e) {}
    var el = document.getElementById('avisos-garagem'), alvo = document.querySelector('.tabbar'); if (!alvo) return;
    if (!el) { el = document.createElement('button'); el.type = 'button'; el.id = 'avisos-garagem'; el.className = 'avisos-garagem'; el.onclick = function () { pai.gsAvisosAbrir(); }; alvo.after(el); }
    el.style.display = n ? '' : 'none'; el.textContent = n + (n === 1 ? ' aviso da garagem para verificar' : ' avisos da garagem para verificar');
  }
  // a garagem mudou (check-in, check-out, vaga, passeio, edição): redesenha se algo daqui depende disso
  window.gsGaragemMudou = function () {
    avisos();
    if (!todasReservas.length && !todosHospedados.length && !reservasManuais.length) return;
    var vs = vinculos(), sig = JSON.stringify(vs); if (sig === ultimaSig) return;
    var antes = {}; try { JSON.parse(ultimaSig || '[]').forEach(function (v) { if (v.saiu) antes[v.gs] = 1; }); } catch (e) {}
    if (ultimaSig && vs.some(function (v) { return v.saiu && !antes[v.gs]; })) pedirReencaixe('Check-out na garagem');
    atualizarTudo();
  };
  function gravar(id, status, quem, evento) {
    var r = reservaPorChave(id); if (!r) return Promise.reject(new Error('reserva não encontrada'));
    var chave = chaveCarro(r), reg = _regStatus(chave, status, evento);
    if (reg.ultimaAlteracao) { reg.ultimaAlteracao.funcionario = quem; reg.ultimaAlteracao.dataHora = evento.dataHora; }
    pedirReencaixe('Status alterado');
    return _persistirAjuste(reg);
  }
  window.gsNaoUsa = function (id, motivo, quem) {
    var r = reservaPorChave(id), aj = r && resolverAjuste(r, ajustesMap);
    var ev = _eventoLog('garagem_nao_usa', 'Não vai usar garagem: ' + motivo, id); ev.funcionario = quem; ev.motivo = motivo; ev.antes = (aj && aj.statusManual) || null;
    return gravar(id, 'sem_garagem', quem, ev);
  };
  window.gsAutorizar = function (id, sim, quem) {
    var r = reservaPorChave(id); if (!r) return Promise.reject(new Error('reserva não encontrada'));
    var ev = _eventoLog(sim ? 'checkin_autorizado' : 'checkin_desautorizado', sim ? 'Check-in autorizado em overbooking' : 'Autorização de check-in retirada', id); ev.funcionario = quem;
    return _persistirAjuste(_montarAjuste(chaveCarro(r), { evento: ev }));
  };
  window.gsDesfazerNaoUsa = function (id, quem) {
    var r = reservaPorChave(id), aj = r && resolverAjuste(r, ajustesMap);
    var ult = ((aj && aj.historico) || []).filter(function (x) { return x && x.tipo === 'garagem_nao_usa'; }).pop();
    var ev = _eventoLog('garagem_vai_usar', 'Desfeito: vai usar garagem', id); ev.funcionario = quem;
    return gravar(id, ult && ult.antes !== 'sem_garagem' ? ult.antes : null, quem, ev);
  };
})();
