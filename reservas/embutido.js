// Encaixe do Reserva de Garagem dentro do GarageSpot (aba Reservas). As regras ficam no index.html, gerado.
(function () {
  'use strict';
  var pdf = null;
  // O leitor de PDF (1,4 MB) só é baixado na hora de importar: não pesa na abertura dos tablets.
  window.garantirPDFJS = function () {
    if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
    if (pdf) return pdf;
    pdf = new Promise(function (ok, erro) {
      var s = document.createElement('script');
      s.src = './pdfjs/pdf.min.js';
      s.onload = function () {
        if (!window.pdfjsLib) { pdf = null; erro(new Error('o leitor de PDF não abriu')); return; }
        window.pdfjsLib.GlobalWorkerOptions.workerSrc = './pdfjs/pdf.worker.min.js';
        ok(window.pdfjsLib);
      };
      s.onerror = function () { pdf = null; s.remove(); erro(new Error('sem internet para carregar o leitor de PDF. Conecte e tente de novo')); };
      document.head.appendChild(s);
    });
    return pdf;
  };
  // Janela aberta aqui dentro: o GarageSpot espera para trocar de versão sozinho.
  window.gsResOcupado = function () {
    var l = document.querySelectorAll('.modal-ov');
    for (var i = 0; i < l.length; i++) if (getComputedStyle(l[i]).display !== 'none') return true;
    var c = document.getElementById('loading');
    return !!(c && c.classList.contains('show'));
  };
  document.addEventListener('DOMContentLoaded', function () {
    // nomes: "Gestão" já é uma aba do GarageSpot; aqui dentro ela vira "Ajustes"
    var renomear = function (id, tx) {
      var t = document.getElementById(id); if (!t) return;
      for (var i = t.childNodes.length - 1; i >= 0; i--) {
        var n = t.childNodes[i];
        if (n.nodeType === 3 && n.textContent.trim()) { n.textContent = ' ' + tx; break; }
        if (n.nodeType === 1 && n.tagName !== 'svg' && n.textContent.trim()) { n.textContent = tx; break; }
      }
      t.title = tx; t.setAttribute('aria-label', tx);
    };
    renomear('tab-mapa', 'Mapa'); renomear('tab-gestao', 'Ajustes');
    var vazio = document.querySelector('#empty-state .empty-sub');
    if (vazio) vazio.textContent = 'Toque em "Reservas (PDF)" e escolha a listagem exportada do Desbravador. Depois, em "Hospedados (Comandas)", a de quem já está no hotel.';
    // legenda recolhida: no celular ela tomava a tela antes do mapa
    var leg = document.querySelector('.legenda');
    if (leg) {
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'leg-abrir'; b.id = 'leg-abrir'; b.setAttribute('aria-expanded', 'false');
      b.textContent = 'O que significa cada cor';
      b.onclick = function () { var a = leg.classList.toggle('aberta'); b.setAttribute('aria-expanded', a ? 'true' : 'false'); };
      leg.parentNode.insertBefore(b, leg);
    }
  });
})();
