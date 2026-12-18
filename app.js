/* Personar — lee data.json (lo escribe el robot) y arma la lista por semanas. */
(function () {
  'use strict';
  var MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  var TIPOS = { single: 'Single', ep: 'EP', album: 'Álbum', compile: 'Compilado' };
  var estado = { vista: 'c', tipo: null, genero: null, texto: '' };
  var datos = null;
  var $ = function (id) { return document.getElementById(id); };

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function plano(s) {
    return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  }
  function fecha(iso) { var p = iso.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function iso(d) {
    return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
  }
  function lunes(d) { var x = new Date(d); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; }
  function tituloSemana(lun) {
    var dom = new Date(lun); dom.setDate(dom.getDate() + 6);
    var a = lun.getDate(), b = dom.getDate();
    if (lun.getMonth() === dom.getMonth()) return 'Semana del ' + a + ' al ' + b + ' de ' + MESES[dom.getMonth()];
    return 'Semana del ' + a + ' de ' + MESES[lun.getMonth()] + ' al ' + b + ' de ' + MESES[dom.getMonth()];
  }
  function diaCorto(isoF) { var d = fecha(isoF); return d.getDate() + ' ' + MESES[d.getMonth()].slice(0, 3); }

  // ---- links ----
  function linkSpotify(a, x) {
    if (a.sp) return 'https://open.spotify.com/artist/' + encodeURIComponent(a.sp);
    return 'https://open.spotify.com/search/' + encodeURIComponent(a.n + ' ' + x.titulo);
  }
  function linkYouTube(a, x) {
    return 'https://www.youtube.com/results?search_query=' + encodeURIComponent(a.n + ' ' + x.titulo);
  }
  function linkClaude(a, x) {
    var q = '¿El artista musical "' + a.n + '" es peruano?\n\n' +
      'Lo encontré con Personar, el radar de música peruana nueva de Aquí Suena Perú. Motivo: ' + (a.m || 'sin confirmar') + '.\n' +
      'Su lanzamiento más reciente es «' + x.titulo + '» (' + x.fecha + '): ' + x.deezer + '\n\n' +
      'Busca en la web y dime: si es de Perú o de origen peruano, de qué ciudad o región, qué género hace y qué tan seguro estás. ' +
      'Si hay varios artistas con ese nombre, dime cuál corresponde a ese lanzamiento.';
    return 'https://claude.ai/new?q=' + encodeURIComponent(q);
  }
  function linkAviso(accion, slug, a) {
    var cuerpo = (accion === 'aprobar'
      ? 'Confirmo que ' + a.n + ' es un artista peruano: que entre al radar de Personar.'
      : 'Sacar a ' + a.n + ' de Personar: no es peruano o no es el artista correcto.') +
      '\n\nSolo dale a «Submit new issue». El robot lo aplica en su siguiente vuelta.';
    return 'https://github.com/' + datos.repo + '/issues/new?title=' +
      encodeURIComponent(accion + ': ' + slug) + '&body=' + encodeURIComponent(cuerpo);
  }

  // ---- filtros ----
  function pasa(x, sinGenero, sinTipo) {
    var a = datos.artistas[x.artista];
    if (!a || a.e !== estado.vista) return false;
    if (!sinTipo && estado.tipo && x.tipo !== estado.tipo) return false;
    if (!sinGenero && estado.genero && x.generos.indexOf(estado.genero) < 0) return false;
    if (estado.texto) {
      var t = plano(a.n + ' ' + x.titulo + ' ' + (x.con || []).join(' ') + ' ' + (x.sello || ''));
      if (t.indexOf(estado.texto) < 0) return false;
    }
    return true;
  }

  function chips(contenedor, opciones, clave) {
    contenedor.innerHTML = opciones.map(function (o) {
      return '<button class="chip" type="button" aria-pressed="' + (estado[clave] === o.v) + '" data-v="' + esc(o.v) + '">' +
        esc(o.t) + ' <span class="t-asp-mono">' + o.n + '</span></button>';
    }).join('');
    contenedor.onclick = function (e) {
      var b = e.target.closest('.chip'); if (!b) return;
      estado[clave] = estado[clave] === b.dataset.v ? null : b.dataset.v;
      pintar();
    };
  }

  function fila(x, mas) {
    var a = datos.artistas[x.artista];
    var hoy = iso(new Date());
    var con = (x.con && x.con.length) ? ' <small>con ' + esc(x.con.slice(0, 3).join(', ')) + '</small>' : '';
    var meta = '<span class="t-asp-mono">' + esc(diaCorto(x.fecha)) + '</span>' +
      '<span class="sello' + (x.fecha > hoy ? ' proximo' : '') + '">' + (x.fecha > hoy ? 'Próximo' : esc(TIPOS[x.tipo] || x.tipo)) + '</span>' +
      (x.generos.length ? '<span>' + esc(x.generos.slice(0, 3).join(' · ')) + '</span>' : '') +
      (a.r ? '<span>' + esc(a.r) + '</span>' : '');
    var escuchar =
      '<a class="boton principal" href="' + esc(x.deezer) + '" target="_blank" rel="noopener">▶ Deezer</a>' +
      '<a class="boton" href="' + esc(linkSpotify(a, x)) + '" target="_blank" rel="noopener">' + (a.sp ? 'Spotify' : 'Buscar en Spotify') + '</a>' +
      '<a class="boton" href="' + esc(linkYouTube(a, x)) + '" target="_blank" rel="noopener">Buscar en YouTube</a>';
    var revisar, motivo = '';
    if (a.e === 'p') {
      motivo = '<p class="motivo"><b>Por confirmar.</b> ' + esc(a.m || '') +
        (mas ? ' · y ' + mas + (mas === 1 ? ' lanzamiento más' : ' lanzamientos más') : '') + '</p>';
      revisar = '<span class="corte"></span>' +
        '<a class="boton claude" href="' + esc(linkClaude(a, x)) + '" target="_blank" rel="noopener">Pregúntale a Claude</a>' +
        '<a class="boton" href="' + esc(linkAviso('aprobar', x.artista, a)) + '" target="_blank" rel="noopener">Es peruano</a>' +
        '<a class="boton" href="' + esc(linkAviso('descartar', x.artista, a)) + '" target="_blank" rel="noopener">Descartar</a>';
    } else {
      revisar = '<a class="boton fino" href="' + esc(linkAviso('descartar', x.artista, a)) + '" target="_blank" rel="noopener" title="Sacar a este artista del radar">No es peruano</a>';
    }
    return '<li class="fila">' +
      '<img class="portada" src="' + esc(x.portada) + '" alt="" loading="lazy" width="72" height="72">' +
      '<div><h3>' + esc(x.titulo) + '</h3><p class="artista">' + esc(a.n) + con + '</p>' +
      '<p class="datos">' + meta + '</p>' + motivo + '</div>' +
      '<div class="acciones">' + escuchar + revisar + '</div></li>';
  }

  function pintar() {
    var L = datos.lanzamientos;
    // contadores de las pestañas
    var nc = 0, np = 0, ap = {};
    L.forEach(function (x) {
      var a = datos.artistas[x.artista]; if (!a) return;
      if (a.e === 'c') nc++; else if (!ap[x.artista]) { ap[x.artista] = 1; np++; }
    });
    $('n-c').textContent = nc; $('n-p').textContent = np;
    document.querySelectorAll('.pestana').forEach(function (b) {
      b.setAttribute('aria-selected', String(b.dataset.vista === estado.vista));
    });
    $('nota-vista').hidden = estado.vista !== 'p';

    // chips: cada grupo se cuenta con el resto de filtros aplicados
    var ct = {}, cg = {};
    L.forEach(function (x) {
      if (pasa(x, false, true)) ct[x.tipo] = (ct[x.tipo] || 0) + 1;
      if (pasa(x, true, false)) x.generos.forEach(function (g) { cg[g] = (cg[g] || 0) + 1; });
    });
    chips($('tipos'), Object.keys(ct).sort(function (a, b) { return ct[b] - ct[a]; })
      .map(function (t) { return { v: t, t: TIPOS[t] || t, n: ct[t] }; }), 'tipo');
    chips($('generos'), Object.keys(cg).sort(function (a, b) { return cg[b] - cg[a]; }).slice(0, 14)
      .map(function (g) { return { v: g, t: g, n: cg[g] }; }), 'genero');

    // por confirmar: una fila por artista (su lanzamiento más reciente), no por lanzamiento
    if (estado.vista === 'p') {
      var vistos = {}, primeros = [];
      L.forEach(function (x) {
        if (!x.fecha || !pasa(x)) return;
        if (vistos[x.artista] == null) { vistos[x.artista] = 0; primeros.push(x); } else vistos[x.artista]++;
      });
      $('semanas').innerHTML = primeros.length
        ? '<section class="semana"><div class="semana-cab"><h2>Por confirmar</h2><p class="t-asp-mono">' +
          primeros.length + (primeros.length === 1 ? ' artista' : ' artistas') + '</p></div><ul class="lista">' +
          primeros.map(function (x) { return fila(x, vistos[x.artista]); }).join('') + '</ul></section>'
        : '';
      $('vacio').hidden = primeros.length > 0;
      return;
    }

    // semanas
    var grupos = {}, orden = [];
    L.forEach(function (x) {
      if (!x.fecha || !pasa(x)) return;
      var k = iso(lunes(fecha(x.fecha)));
      if (!grupos[k]) { grupos[k] = []; orden.push(k); }
      grupos[k].push(x);
    });
    orden.sort().reverse();
    $('semanas').innerHTML = orden.map(function (k) {
      var g = grupos[k];
      return '<section class="semana"><div class="semana-cab"><h2>' + esc(tituloSemana(fecha(k))) + '</h2>' +
        '<p class="t-asp-mono">' + g.length + (g.length === 1 ? ' lanzamiento' : ' lanzamientos') + '</p></div>' +
        '<ul class="lista">' + g.map(function (x) { return fila(x); }).join('') + '</ul></section>';
    }).join('');
    $('vacio').hidden = orden.length > 0;
  }

  document.querySelectorAll('.pestana').forEach(function (b) {
    b.addEventListener('click', function () { estado.vista = b.dataset.vista; estado.tipo = estado.genero = null; pintar(); });
  });
  $('buscar').addEventListener('input', function (e) { estado.texto = plano(e.target.value.trim()); pintar(); });

  fetch('data.json', { cache: 'no-cache' })
    .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(function (d) {
      datos = d;
      var cuando = '';
      if (d.actualizado) {
        var f = new Date(d.actualizado);
        cuando = 'Última vuelta: ' + f.getDate() + ' ' + MESES[f.getMonth()].slice(0, 3) + ', ' +
          ('0' + f.getHours()).slice(-2) + ':' + ('0' + f.getMinutes()).slice(-2) + ' · ';
      }
      $('pulso').textContent = cuando + 'siguiendo a ' + d.siguiendo.toLocaleString('es-PE') + ' artistas';
      pintar();
    })
    .catch(function () {
      $('pulso').textContent = 'No pude cargar la lista';
      $('vacio').textContent = 'No pude cargar la lista. Recarga la página en un momento.';
      $('vacio').hidden = false;
    });
})();
