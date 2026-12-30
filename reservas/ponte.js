// Ponte Reservas ↔ garagem (v2.7.0.0). Arquivo do GarageSpot: o Reserva de Garagem continua igual; aqui só se EMBRULHAM
// três funções dele. A garagem manda: check-in feito lá aparece aqui como HOSPEDADO; check-out feito lá tira daqui.
// Nada é gravado sobre o PDF: o vínculo é lido das hospedagens da garagem a cada cálculo do mapa.
(function () {
  'use strict';
  var pai = null;
  try { if (window.parent !== window && window.parent.gsReservasVinculos) pai = window.parent; } catch (e) { pai = null; }
  if (!pai) return;                       // aberto fora do GarageSpot: nada muda
  var DIA = 864e5, cacheHG = {}, ultimaSig = null, ultimaPub = '';

  function vinculos() { try { return pai.gsReservasVinculos() || []; } catch (e) { return []; } }
  function dia(iso) { var p = String(iso || '').split('-'); return p.length === 3 ? new Date(+p[0], +p[1] - 1, +p[2]) : null; }
  function iso(d) { return isoDataChave(d); }
  // o check-in da garagem caiu DENTRO da estadia? (no dia da troca, o hóspede que sai e o que chega nunca se confundem)
  function estadia(x, v) { var e = dia(v.entrada); return !!(e && x.apto && x.apto !== '-' && String(x.apto) === String(v.apto) && x.entrada <= e && x.saida > e); }

  function limpar(r) {
    if (!r._gsOrig) return;
    var o = r._gsOrig; delete r._gsOrig; delete r._gs; delete r.ehHospedado;
    ['garagem', 'garagemOrig', 'tipoVeiculo', 'semGaragemPDF'].forEach(function (k) { if (o[k] === undefined) delete r[k]; else r[k] = o[k]; });
  }
  function hospedar(r, v) {
    var c = classeTamanho(r);
    r._gsOrig = { garagem: r.garagem, garagemOrig: r.garagemOrig, tipoVeiculo: r.tipoVeiculo, semGaragemPDF: r.semGaragemPDF };
    r._gs = v; r.ehHospedado = true; r.semGaragemPDF = false;
    r.tipoVeiculo = c === 'm' ? 'moto' : (c === 'g' ? 'G' : 'P');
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
      garagem: garagemDeTipoVeiculo(v.tipo), origem: 'Walk-in', canal: '', obs: '', ehGrupo: false, ehMultiplo: false, ehHospedado: true, tipoVeiculo: v.tipo,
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
      if (h) { h._gs = v; return; }
      var r = rs.find(function (x) { return !x._gs && estadia(x, v); });
      if (r) hospedar(r, v); else if (dia(v.entrada)) extras.push(semReserva(v));
    });
    return rs.concat(hs, extras);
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
        e: iso(r.entrada), s: iso(r.saida), tipo: classeTamanho(r), st: r._statusEfetivo === 'aguardando' ? 'aguardando' : 'confirmado', over: over.has(r) && !r.ehHospedado,
        seq: r._carroSeq || 1, tot: r._carroTotal || 1, orig: r.canalOTA || r.origem || '', hosp: !!r.ehHospedado, nu: nu });
    });
    return { v: 1, res: uploadInfo ? { nome: uploadInfo.nomeArquivo || '', em: uploadInfo.emissaoMs || null } : null,
      hosp: uploadInfoHosp ? { nome: uploadInfoHosp.nomeArquivo || '', em: uploadInfoHosp.emissaoMs || null } : null, itens: itens };
  }
  function publicar(r) {
    try { var t = JSON.stringify(resumo(r.rC, r.aloc)); if (t === ultimaPub) return; ultimaPub = t; pai.gsReservasReceber(t); }
    catch (e) { console.warn('publicar reservas falhou', e); }
  }

  // chamado pelo index.html imediatamente antes do init() dele
  window.gsEncaixar = function () {
    var _calc = computarAlocacao, _det = abrirDetalheReserva, _infoR = salvarUploadInfo, _infoH = salvarUploadInfoHosp;
    var ultimo = null;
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
      try { ultimo = _calc(); }
      finally { Object.keys(guardados).forEach(function (k) { if (ajustesMap[k] && ajustesMap[k].statusManual == null) ajustesMap[k].statusManual = guardados[k]; }); }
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
      if (!res.ehHospedado && !res._semGaragem && isoDataChave(res.entrada) === isoDataChave(new Date())) {
        var b = document.createElement('button'); b.className = 'btn btn-primary'; b.id = 'detalhe-checkin';
        b.textContent = res._over ? 'Overbooking: sem check-in' : 'Fazer check-in'; b.disabled = !!res._over;
        b.onclick = function () { var id = chaveCarro(res); fecharDetalhe(); pai.gsReservaAbrir(id); };
        acoes.insertBefore(b, acoes.firstChild);
        acoes.querySelectorAll('.btn-primary').forEach(function (x) { if (x !== b) { x.classList.remove('btn-primary'); x.classList.add('btn-ghost'); } });
      }
    };
    // sem nada importado aqui, a garagem também fica sabendo
    setTimeout(function () { Promise.resolve(window.__appReady).then(function () { if (!ultimo) publicar({ rC: [], aloc: {} }); }); }, 0);
  };

  // a garagem mudou (check-in, check-out, vaga, passeio, edição): redesenha se algo daqui depende disso
  window.gsGaragemMudou = function () {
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
  window.gsDesfazerNaoUsa = function (id, quem) {
    var r = reservaPorChave(id), aj = r && resolverAjuste(r, ajustesMap);
    var ult = ((aj && aj.historico) || []).filter(function (x) { return x && x.tipo === 'garagem_nao_usa'; }).pop();
    var ev = _eventoLog('garagem_vai_usar', 'Desfeito: vai usar garagem', id); ev.funcionario = quem;
    return gravar(id, ult && ult.antes !== 'sem_garagem' ? ult.antes : null, quem, ev);
  };
})();
