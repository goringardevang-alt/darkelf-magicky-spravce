// ==UserScript==
// @name         Dark Elf - Magický správce
// @namespace    https://github.com/goringardevang-alt/darkelf-magicky-spravce
// @version      1.82
// @description  Magic list pro darkelf.cz: přečte ho, zkontroluje MO a šance podle tvé SK, naloží dávku do kouzlení, spočítá manu a hlídá, co se doopravdy seslalo. Vše v jednom souboru.
// @author       Gorin & Claude Opus 5 (základ: Noxtrip)
// @match        *://*.darkelf.cz/*
// @grant        none
// @homepageURL  https://github.com/goringardevang-alt/darkelf-magicky-spravce
// @supportURL   https://github.com/goringardevang-alt/darkelf-magicky-spravce/issues
// @updateURL    https://raw.githubusercontent.com/goringardevang-alt/darkelf-magicky-spravce/main/darkelf-magicky-spravce.user.js
// @downloadURL  https://raw.githubusercontent.com/goringardevang-alt/darkelf-magicky-spravce/main/darkelf-magicky-spravce.user.js
// ==/UserScript==

// ─────────────────────────────────────────────────────────────
// Dark Elf - Magický správce v1.82   (Core Utils v2.57 uvnitř)
//
// Základ: magický skript od Noxtripa.
// Přepsal a rozšířil Claude Opus 5 ve spolupráci s Gorinem.
//
// Sestavený soubor — needituj ho, po aktualizaci by se změny ztratily.
// Chyba nebo nápad: https://github.com/goringardevang-alt/darkelf-magicky-spravce/issues
// ─────────────────────────────────────────────────────────────

if (!window.DarkElfUtils) {
(function() {
    'use strict';

    window.DarkElfUtils = {
        VERSION: '2.57',

        getLeague: function() {
            const isValid = (val) => val && val !== '0' && val.toLowerCase() !== 'default' && val !== '';

            let apiLeague = localStorage.getItem("de_league_api");
            if (isValid(apiLeague)) return apiLeague.toUpperCase();

            let m = window.location.href.match(/[?&](?:l|liga)=([^&]+)/i);
            if (m && isValid(m[1])) return m[1].toUpperCase();

            let hMatch = window.location.host.match(/^([a-z0-9]+)\.darkelf\.cz/i);
            if (hMatch && isValid(hMatch[1]) && hMatch[1].toLowerCase() !== 'www') return hMatch[1].toUpperCase();

            try {
                let b = document.body;
                if (b) {
                    let onload = b.getAttribute('onload') || '';
                    let mOnload = onload.match(/mapStart\(['"](.+?)['"]\)/);
                    if (mOnload && isValid(mOnload[1])) return mOnload[1].toUpperCase();

                    let mText = b.innerHTML.match(/Liga\s+([A-Z0-9]{1,4})(?:[,\s<]|$)/i);
                    if (mText && isValid(mText[1])) return mText[1].toUpperCase();
                }
            } catch(e) {}

            let fallback = localStorage.getItem("de_last_known_league");
            if (isValid(fallback)) return fallback.toUpperCase();

            return 'DEFAULT';
        },

        getGameLeague: function() {
            const isValid = (val) => val && val !== '0' && val.toLowerCase() !== 'default';
            const zVolani = (b) => {
                const m = b && /(?:PageLoad|mapStart|sendTextAreaSpells)\(\s*['"]([^'"]+)['"]/
                    .exec(b.getAttribute('onload') || '');
                return m && isValid(m[1]) ? m[1] : null;
            };
            try {

                let l = zVolani(document.body);
                if (l) return l;
                const tl = document.getElementById('b_send_selected');
                const m = tl && /sendTextAreaSpells\(\s*['"]([^'"]+)['"]/.exec(tl.getAttribute('onclick') || '');
                if (m && isValid(m[1])) return m[1];

                const rodic = window.parent;
                for (let i = 0; rodic && i < rodic.frames.length; i++) {
                    try { l = zVolani(rodic.frames[i].document.body); } catch (e) { l = null; }
                    if (l) return l;
                }
            } catch (e) {  }

            try {
                const api = localStorage.getItem('de_league_api');
                if (isValid(api)) return api;
            } catch (e) {  }
            return this.getLeague();
        },

        fetchPage: async function(url, ttlSekund) {
            const klicCache = 'de_fetch:' + url;
            if (ttlSekund) {
                try {
                    const raw = sessionStorage.getItem(klicCache);
                    const ulozene = raw ? JSON.parse(raw) : null;
                    const P = window.DarkElfUtils.Prihlaseni;
                    const p = (P && P.precti()) || {};
                    const prihlasen = Math.max(p.ts || 0, p.tsId || 0, p.tsCizi || 0);
                    if (ulozene && ulozene.t >= prihlasen && (Date.now() - ulozene.t) < ttlSekund * 1000) {
                        const konecCache = window.DarkElfUtils.Mereni.usek('z cache ' + url);
                        const doc = new DOMParser().parseFromString(ulozene.html, 'text/html');
                        konecCache();
                        return doc;
                    }
                } catch (e) {  }
            }
            window.DarkElfUtils.Net.start(url);
            const konecMereni = window.DarkElfUtils.Mereni.usek('fetch ' + url);
            try {
                const res = await fetch(url, { credentials: 'include' });
                const buffer = await res.arrayBuffer();
                const text = new TextDecoder('windows-1250').decode(buffer);

                if (ttlSekund && text.length < 2000000) {
                    try { sessionStorage.setItem(klicCache, JSON.stringify({ t: Date.now(), html: text })); }
                    catch (e) {  }
                }
                return new DOMParser().parseFromString(text, 'text/html');
            } catch (e) {
                console.error("DarkElfUtils.fetchPage error:", e);
                return null;
            } finally {
                konecMereni();
                window.DarkElfUtils.Net.end();
            }
        },

        injectCSS: function(cssString, id = 'de-custom-styles') {
            if (!document.getElementById(id)) {
                let style = document.createElement('style');
                style.id = id;
                style.innerHTML = cssString;
                document.head.appendChild(style);
            }
        },

        Cache: {
            _getMidnight: function() {
                let d = new Date();
                d.setHours(24, 0, 0, 0);
                return d.getTime();
            },
            _buildKey: function(namespace, identifier) {
                const league = window.DarkElfUtils.getLeague() || 'ALL';
                return `DE_CACHE_${league}_${namespace}_${identifier}`;
            },

            set: function(namespace, identifier, value, expiresAt) {
                const key = this._buildKey(namespace, identifier);
                this._zapomen(namespace, identifier);
                try {
                    if (value === null || value === undefined) {
                        localStorage.removeItem(key);
                        return true;
                    }
                    this._uklidJednouDenne();
                    const text = JSON.stringify({
                        data: value,
                        expires: expiresAt || this._getMidnight()
                    });
                    if (this._zapis(key, text)) return true;
                    this._uklidProsle();
                    if (this._zapis(key, text)) return true;
                    this._uklidCiziLigy();
                    if (this._zapis(key, text)) return true;
                    console.warn('DarkElfUtils.Cache: úložiště je plné, ' + key + ' se neuložil');
                    return false;
                } catch (e) {
                    console.warn('DarkElfUtils.Cache.set:', e && e.message);
                    return false;
                }
            },

            _zapis: function(key, text) {
                try { localStorage.setItem(key, text); return true; }
                catch (e) { return false; }
            },

            _klice: function() {
                const out = [];
                for (let i = 0; i < localStorage.length; i++) {
                    const k = localStorage.key(i);
                    if (k && k.indexOf('DE_CACHE_') === 0) out.push(k);
                }
                return out;
            },

            _uklidProsle: function() {
                this._zapomen();
                const ted = Date.now();
                let smazano = 0;
                this._klice().forEach(k => {
                    const m = String(localStorage.getItem(k) || '').match(/"expires":(\d+)\D*$/);
                    if (m && parseInt(m[1], 10) < ted) { localStorage.removeItem(k); smazano++; }
                });
                return smazano;
            },

            _uklidCiziLigy: function() {
                this._zapomen();
                const liga = window.DarkElfUtils.getLeague() || 'ALL';
                const vlastni = 'DE_CACHE_' + liga + '_';
                let smazano = 0;
                this._klice().forEach(k => {
                    if (k.indexOf(vlastni) === 0) return;
                    if (!/^DE_CACHE_[^_]+_api_/.test(k)) return;
                    localStorage.removeItem(k);
                    smazano++;
                });
                return smazano;
            },

            _uklidJednouDenne: function() {
                const d = new Date();
                const dnes = d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
                try {
                    if (localStorage.getItem('de_cache_uklid') === dnes) return;
                    this._uklidProsle();
                    localStorage.setItem('de_cache_uklid', dnes);
                } catch (e) {  }
            },

            _PAMATOVAT: { api_map_json: true, api_treaties_json: true },
            _pamet: {},

            _zapomen: function(namespace, identifier) {
                if (namespace === undefined) this._pamet = {};
                else delete this._pamet[namespace + '_' + identifier];
            },

            get: function(namespace, identifier) {
                const key = this._buildKey(namespace, identifier);
                const pametKlic = namespace + '_' + identifier;
                const pamatovat = this._PAMATOVAT[pametKlic] === true;
                let p = pamatovat ? this._pamet[pametKlic] : null;
                if (p && (p.key !== key || Date.now() > p.expires)) {
                    delete this._pamet[pametKlic];
                    p = null;
                }
                if (p && p.overeno) return p.data;

                const raw = localStorage.getItem(key);
                if (p) {
                    if (raw === p.raw) {
                        this._overeno(p);
                        return p.data;
                    }
                    delete this._pamet[pametKlic];
                }
                if (!raw) return null;
                try {
                    const payload = JSON.parse(raw);
                    if (payload && payload.expires) {
                        if (Date.now() > payload.expires) {
                            localStorage.removeItem(key);
                            return null;
                        }
                        if (pamatovat) {
                            const novy = { key: key, raw: raw, data: payload.data, expires: payload.expires, overeno: false };
                            this._pamet[pametKlic] = novy;
                            this._overeno(novy);
                        }
                        return payload.data;
                    }
                    return payload.data !== undefined ? payload.data : payload;
                } catch (e) {
                    return null;
                }
            },

            _overeno: function(p) {
                p.overeno = true;
                Promise.resolve().then(function() { p.overeno = false; });
            }
        },

        Races: {
            0:  { key: 'men',          cz: 'Lidé',         baseTurns: 8  },
            1:  { key: 'barbarians',   cz: 'Barbaři',      baseTurns: 7  },
            2:  { key: 'orcs',         cz: 'Skřeti',       baseTurns: 10 },
            3:  { key: 'uruks',        cz: 'Skuruti',      baseTurns: 9  },
            4:  { key: 'necromancers', cz: 'Nekromanti',   baseTurns: 8  },
            5:  { key: 'magi',         cz: 'Mágové',       baseTurns: 7  },
            6:  { key: 'elves',        cz: 'Elfové',       baseTurns: 7  },
            7:  { key: 'dark elves',   cz: 'Temní elfové', baseTurns: 6  },
            8:  { key: 'dwarves',      cz: 'Trpaslíci',    baseTurns: 6  },
            9:  { key: 'hobbits',      cz: 'Hobiti',       baseTurns: 11 },
            10: { key: 'ents',         cz: 'Enti',         baseTurns: 5  },

            byId:  function(id) { return this[id] || null; },
            byKey: function(key) {
                for (let id in this) {
                    if (typeof this[id] === 'object' && this[id].key === key) return { id: parseInt(id), ...this[id] };
                }
                return null;
            },
            byCz:  function(name) {
                if (!name) return null;
                name = name.toLowerCase();
                for (let id in this) {
                    if (typeof this[id] === 'object' && this[id].cz.toLowerCase() === name) return { id: parseInt(id), ...this[id] };
                }
                return null;
            }
        },

        UnitStats: {
            "men":          { 1: { attack: 1, defence: 5 }, 2: { attack: 7, defence: 3 }, 3: { attack: 4, defence: 4 } },
            "barbarians":   { 1: { attack: 4, defence: 3 }, 2: { attack: 9, defence: 3 }, 3: { attack: 5, defence: 4 } },
            "orcs":         { 1: { attack: 2, defence: 4 }, 2: { attack: 5, defence: 3 }, 3: { attack: 3, defence: 3 } },
            "uruks":        { 1: { attack: 3, defence: 3 }, 2: { attack: 7, defence: 1 }, 3: { attack: 5, defence: 3 } },
            "necromancers": { 1: { attack: 1, defence: 4 }, 2: { attack: 7, defence: 2 }, 3: { attack: 5, defence: 3 } },
            "magi":         { 1: { attack: 3, defence: 5 }, 2: { attack: 7, defence: 2 }, 3: { attack: 3, defence: 5 } },
            "elves":        { 1: { attack: 2, defence: 6 }, 2: { attack: 6, defence: 4 }, 3: { attack: 5, defence: 5 } },
            "dark elves":   { 1: { attack: 3, defence: 5 }, 2: { attack: 8, defence: 3 }, 3: { attack: 4, defence: 5 } },
            "dwarves":      { 1: { attack: 2, defence: 7 }, 2: { attack: 5, defence: 6 }, 3: { attack: 3, defence: 7 } },
            "hobbits":      { 1: { attack: 2, defence: 2 }, 2: { attack: 4, defence: 2 }, 3: { attack: 1, defence: 2 } },
            "ents":         { 1: { attack: 4, defence: 6 }, 2: { attack: 8, defence: 8 }, 3: { attack: 3, defence: 6 } }
        },

        UnitPrices: {
            "men":          [[30, 0], [90, 7],   [150, 20]],
            "barbarians":   [[40, 0], [100, 5],  [160, 20]],
            "orcs":         [[30, 0], [160, 8],  [100, 30]],
            "uruks":        [[50, 0], [130, 4],  [120, 30]],
            "necromancers": [[10, 0], [0, 15],   [150, 15]],
            "magi":         [[0, 5],  [0, 20],   [0, 15]],
            "elves":        [[25, 0], [60, 8],   [100, 15]],
            "dark elves":   [[30, 0], [50, 9],   [60, 10]],
            "dwarves":      [[10, 0], [40, 2],   [200, 2]],
            "hobbits":      [[22, 0], [100, 10], [100, 30]],
            "ents":         [[20, 0], [90, 0],   [200, 0]]
        },

        UnitWages: {
            "men":          [1, 5, 10],
            "barbarians":   [2, 4, 11],
            "orcs":         [2, 9, 14],
            "uruks":        [2, 5, 15],
            "necromancers": [1, 3, 10],
            "magi":         [1, 6, 7],
            "elves":        [1, 5, 9],
            "dark elves":   [1, 5, 10],
            "dwarves":      [1, 3, 9],
            "hobbits":      [3, 10, 17],
            "ents":         [0, 0, 0]
        },

        FortressMap: {
            'p2': { key: 'wooden_walls',     cz: 'Dřevěné hradby',  bonus: [1, 1.1]  },
            'p3': { key: 'small_fortress',   cz: 'Malá pevnost',    bonus: [1.1, 1.2] },
            'p4': { key: 'medium_fortress',  cz: 'Střední pevnost', bonus: [1.25, 1.5] },
            'p5': { key: 'large_fortress',   cz: 'Velká pevnost',   bonus: [1.5, 2]   }
        },

        TowerMap: {
            'm2': { key: 'shrine',        cz: 'Obřadní svatyně',       magAdd: 5,  magMul: 1   },
            'm3': { key: 'small_tower',   cz: 'Malá magická věž',      magAdd: 20, magMul: 1   },
            'm4': { key: 'medium_tower',  cz: 'Střední magická věž',   magAdd: 0,  magMul: 1.5 },
            'm5': { key: 'large_tower',   cz: 'Velká magická věž',     magAdd: 0,  magMul: 2.0 },
            'm6': { key: 'defense_tower', cz: 'Obranná magická věž',   magAdd: 50, magMul: 1   },
            'm7': { key: 'temple',        cz: 'Chrám',                 magAdd: 0,  magMul: 4.0 }
        },

        parseHerniCas: function(raw) {
            const m = String(raw == null ? '' : raw).match(
                /^\s*(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?\s*$/);
            if (!m) return NaN;
            const d = new Date(+m[3], +m[2] - 1, +m[1],
                               +(m[4] || 0), +(m[5] || 0), +(m[6] || 0));

            return (d.getFullYear() === +m[3] && d.getMonth() === (+m[2] - 1)
                    && d.getDate() === +m[1]) ? d.getTime() : NaN;
        },

        _extractImgSuffix: function(imgStr) {
            if (!imgStr) return null;
            const match = imgStr.match(/([vpm]\d+)\.gif/i);
            return match ? match[1] : null;
        },

        parseFortress: function(imgPevnost) {
            const suffix = this._extractImgSuffix(imgPevnost);
            return suffix ? (this.FortressMap[suffix] || null) : null;
        },

        parseTower: function(imgVez) {
            const suffix = this._extractImgSuffix(imgVez);
            return suffix ? (this.TowerMap[suffix] || null) : null;
        },

        MapAPI: {
            _lastFetchTime: 0,
            _MIN_INTERVAL_MS: 120000,
            _RATE_LIMIT_MS: 6000,

            _nahrazovani: null,

            fetch: async function(area, force) {
                const now = Date.now();
                const cached = window.DarkElfUtils.Cache.get('api', 'map_json');

                if (!this._patriPrihlasenemu(cached)) {
                    return this._nahradCizi(area);
                }

                if (!force && cached && cached._fetchedAt && !this._jeNovySnimek(cached, now)) {
                    return cached;
                }

                if ((now - this._lastFetchTime) < this._RATE_LIMIT_MS) {
                    console.warn('DarkElfUtils.MapAPI: Rate limit, vracím cache');
                    return cached || null;
                }

                const vysledek = await this._stahni(area);
                return vysledek.data || cached || null;
            },

            getCountry: function(countryId) {
                const cached = window.DarkElfUtils.Cache.get('api', 'map_json');
                if (!cached || !Array.isArray(cached.zeme)) return null;
                return this._podleId(cached.zeme).get(parseInt(countryId, 10)) || null;
            },

            _indexy: new WeakMap(),
            _podleId: function(pole) {
                let idx = this._indexy.get(pole);
                if (!idx) {
                    idx = new Map();
                    pole.forEach(function(x) { if (x && !idx.has(x.id)) idx.set(x.id, x); });
                    this._indexy.set(pole, idx);
                }
                return idx;
            },

            getHeader: function() {
                const cached = window.DarkElfUtils.Cache.get('api', 'map_json');
                return cached ? cached.hlavicka : null;
            },

            getPrivate: function(countryId) {
                const country = this.getCountry(countryId);
                return country ? country.private : null;
            },

            getRace: function(countryId) {
                const country = this.getCountry(countryId);
                if (!country) return null;
                return window.DarkElfUtils.Races.byId(country.id_rasa);
            },

            getMyRace: function() {
                const cached = window.DarkElfUtils.Cache.get('api', 'map_json');
                const hlavicka = cached && cached.hlavicka;
                if (!hlavicka || !Array.isArray(cached.zeme)) return null;

                if (!this._patriPrihlasenemu(cached)) return null;

                const mojeId = String(hlavicka.id_hrace == null ? '' : hlavicka.id_hrace);
                const mojeJmeno = hlavicka.hrac || null;

                for (const z of cached.zeme) {
                    const sedi = (mojeId && String(z.id_hrac) === mojeId)
                        || (!mojeId && mojeJmeno && z.hrac === mojeJmeno);
                    if (sedi && z.id_rasa != null) {
                        return window.DarkElfUtils.Races.byId(z.id_rasa);
                    }
                }
                return null;
            },

            getMe: function() {
                const cached = window.DarkElfUtils.Cache.get('api', 'map_json');
                const stav = this._stavSnimku(cached);
                if (stav !== 'ok' && stav !== 'neznamo') return null;
                const h = cached.hlavicka;
                if (h.id_hrace == null && !h.hrac) return null;
                return {
                    id: h.id_hrace == null ? null : String(h.id_hrace),
                    jmeno: h.hrac || null,
                    id_aliance: h.id_aliance == null ? null : parseInt(h.id_aliance, 10),
                    overeno: stav === 'ok'
                };
            },

            getFortress: function(countryId) {
                const country = this.getCountry(countryId);
                if (!country) return null;
                return window.DarkElfUtils.parseFortress(country.img_pevnost);
            },

            getTower: function(countryId) {
                const country = this.getCountry(countryId);
                if (!country) return null;
                return window.DarkElfUtils.parseTower(country.img_vez);
            },

            _jeNovySnimek: function(cached, now) {
                if ((now - cached._fetchedAt) >= this._MIN_INTERVAL_MS) return true;
                const raw = cached.hlavicka && cached.hlavicka.cache_next_refresh;
                const t = window.DarkElfUtils.parseHerniCas(raw);
                return Number.isFinite(t) ? (now >= t) : false;
            },

            isStale: function() {
                const cached = window.DarkElfUtils.Cache.get('api', 'map_json');
                if (!cached || !cached._fetchedAt) return true;
                if (!this._patriPrihlasenemu(cached)) return true;
                return this._jeNovySnimek(cached, Date.now());
            },

            _patriPrihlasenemu: function(snimek) {
                const stav = this._stavSnimku(snimek);
                return stav !== 'cizi' && stav !== 'predVstupem';
            },

            _stavSnimku: function(snimek) {
                const h = snimek && snimek.hlavicka;
                if (!h) return 'zadny';
                const P = window.DarkElfUtils.Prihlaseni;
                const p = P ? P.precti() : null;
                if (!p) return 'neznamo';
                const kdy = snimek._fetchedAt || 0;
                const idSnimku = String(h.id_hrace == null ? '' : h.id_hrace);
                if (p.id) {
                    if (idSnimku === p.id) return 'ok';
                    return kdy < (p.ts || p.tsId || 0) ? 'cizi' : 'ok';
                }
                if (p.ciziId && idSnimku === p.ciziId && kdy < (p.ts || p.tsCizi || 0)) return 'cizi';
                if (p.ts) return kdy < p.ts ? 'predVstupem' : 'ok';
                return 'neznamo';
            },

            _stahni: async function(area) {
                const now = Date.now();
                const url = area != null ? `/map_export_json.asp?area=${area}` : '/map_export_json.asp';
                window.DarkElfUtils.Net.start(url);
                const konecMereni = window.DarkElfUtils.Mereni.usek('fetch ' + url);
                try {
                    const resp = await fetch(url, { credentials: 'include' });
                    const data = await resp.json();

                    if (data.error) {
                        console.warn('DarkElfUtils.MapAPI:', data.error, 'retry_after:', data.retry_after);
                        return { chyba: data.error, retryAfter: data.retry_after };
                    }

                    data._fetchedAt = now;
                    this._lastFetchTime = now;

                    if (data.hlavicka && data.hlavicka.liga != null && data.hlavicka.liga !== '') {
                        localStorage.setItem('de_league_api', String(data.hlavicka.liga));
                    }

                    window.DarkElfUtils.Cache.set('api', 'map_json', data);
                    return { data: data };
                } catch(e) {
                    console.error('DarkElfUtils.MapAPI.fetch:', e);
                    return { vyjimka: e };
                } finally {
                    konecMereni();
                    window.DarkElfUtils.Net.end();
                }
            },

            _nahradCizi: function(area) {
                return window.DarkElfUtils.Prihlaseni._nahradSnimek(this, 'map_json', () => this._stahni(area));
            }
        },

        TreatiesAPI: {
            _lastFetchTime: 0,
            _MIN_INTERVAL_MS: 120000,
            _RATE_LIMIT_MS: 6000,

            TreatyTypes: {
                1: { cz: 'Vojenská',      key: 'military' },
                2: { cz: 'Magická',       key: 'magic' },
                3: { cz: 'Obchodní',      key: 'trade' },
                4: { cz: 'Volný průchod', key: 'passage' },
                5: { cz: 'Zrušena',       key: 'cancelled' },
                6: { cz: 'Válka',         key: 'war' },
                7: { cz: 'Mír',           key: 'peace' }
            },
            TREATY_MILITARY: 1,
            TREATY_PASSAGE: 4,
            TREATY_WAR: 6,

            _nahrazovani: null,

            fetch: async function(force) {
                const now = Date.now();
                const cached = window.DarkElfUtils.Cache.get('api', 'treaties_json');

                if (!this._patriPrihlasenemu(cached)) {
                    return window.DarkElfUtils.Prihlaseni._nahradSnimek(this, 'treaties_json', () => this._stahni());
                }

                if (!force && cached && cached._fetchedAt && (now - cached._fetchedAt) < this._MIN_INTERVAL_MS) {
                    return cached;
                }

                if ((now - this._lastFetchTime) < this._RATE_LIMIT_MS) {
                    console.warn('DarkElfUtils.TreatiesAPI: Rate limit, vracím cache');
                    return cached || null;
                }

                const vysledek = await this._stahni();
                return vysledek.data || cached || null;
            },

            _stahni: async function() {
                const now = Date.now();
                window.DarkElfUtils.Net.start('/smlouvy_export_json.asp');
                const konecMereni = window.DarkElfUtils.Mereni.usek('fetch /smlouvy_export_json.asp');
                try {
                    const resp = await fetch('/smlouvy_export_json.asp', { credentials: 'include' });
                    const data = await resp.json();

                    if (data.error) {
                        console.warn('DarkElfUtils.TreatiesAPI:', data.error, 'retry_after:', data.retry_after);
                        return { chyba: data.error, retryAfter: data.retry_after };
                    }

                    data._fetchedAt = now;
                    this._lastFetchTime = now;
                    window.DarkElfUtils.Cache.set('api', 'treaties_json', data);
                    return { data: data };
                } catch(e) {
                    console.error('DarkElfUtils.TreatiesAPI.fetch:', e);
                    return { vyjimka: e };
                } finally {
                    konecMereni();
                    window.DarkElfUtils.Net.end();
                }
            },

            _patriPrihlasenemu: function(snimek) {
                return window.DarkElfUtils.MapAPI._patriPrihlasenemu(snimek);
            },

            getCountry: function(countryId) {
                const cached = window.DarkElfUtils.Cache.get('api', 'treaties_json');
                if (!cached || !Array.isArray(cached.smlouvy)) return null;
                return window.DarkElfUtils.MapAPI._podleId(cached.smlouvy).get(parseInt(countryId, 10)) || null;
            },

            getHeader: function() {
                const cached = window.DarkElfUtils.Cache.get('api', 'treaties_json');
                return cached ? cached.hlavicka : null;
            },

            getNeighbors: function(countryId) {
                const entry = this.getCountry(countryId);
                if (!entry) return [];
                const neighbors = [];
                for (let i = 1; i <= 10; i++) {
                    const val = entry['s' + i];
                    if (val != null) neighbors.push(val);
                }
                return neighbors;
            },

            getExpiring: function(countryId) {
                const out = new Map();

                if (!this._patriPrihlasenemu(window.DarkElfUtils.Cache.get('api', 'treaties_json'))) return out;
                const entry = this.getCountry(countryId);
                if (!entry || !entry.private) return out;

                for (let i = 1; i <= 10; i++) {
                    const neighborId = entry['s' + i];
                    if (neighborId == null) continue;
                    const expiring = entry.private['d' + i];
                    if (expiring == null || expiring === 0) continue;
                    if (expiring === entry.private['sm' + i]) continue;
                    out.set(neighborId, expiring);
                }
                return out;
            },

            getMilitaryAllianceDefence: function(countryId) {
                if (!this._patriPrihlasenemu(window.DarkElfUtils.Cache.get('api', 'treaties_json'))) return 0;
                const entry = this.getCountry(countryId);
                if (!entry || !entry.private) return 0;

                let totalPower = 0;
                for (let i = 1; i <= 10; i++) {
                    const treatyType = entry.private['sm' + i];
                    const neighborId = entry['s' + i];

                    if (treatyType === window.DarkElfUtils.TreatiesAPI.TREATY_MILITARY && neighborId != null) {

                        const ally = window.DarkElfUtils.MapAPI.getCountry(neighborId);
                        if (ally) {
                            totalPower += ally.land_power || 0;
                        }
                    }
                }
                return totalPower;
            },

            isStale: function() {
                const cached = window.DarkElfUtils.Cache.get('api', 'treaties_json');
                if (!cached || !cached._fetchedAt) return true;
                if (!this._patriPrihlasenemu(cached)) return true;
                return (Date.now() - cached._fetchedAt) >= this._MIN_INTERVAL_MS;
            }
        }
    };

    window.DarkElfUtils.AllianceAPI = {

        DONOR_IDS: [6, 7, 8, 10],

        DISCOUNT_CATS: {
            spells:   { native: 6,  base: 20, capNative: 40, capOther: 30 },
            towers:   { native: 7,  base: 10, capNative: 30, capOther: 20 },
            fortify:  { native: 8,  base: 20, capNative: 40, capOther: 30 },
            timewarp: { native: 10, base: 20, capNative: 40, capOther: 30 }
        },

        _registryKey: function() {
            return 'de_alliance_races_' + (window.DarkElfUtils.getLeague() || 'ALL');
        },
        _getRegistry: function() {
            try { return JSON.parse(localStorage.getItem(this._registryKey())) || {}; }
            catch(e) { return {}; }
        },
        _registryDayKey: function() {
            return this._registryKey() + '_den';
        },

        _updateRegistry: function(zeme, den) {
            if (!Array.isArray(zeme)) return;
            let reg = this._getRegistry();

            den = parseInt(den, 10);
            if (Number.isInteger(den)) {
                const prev = parseInt(localStorage.getItem(this._registryDayKey()), 10);
                if (Number.isInteger(prev) && den < prev) {
                    reg = {};
                    try { localStorage.removeItem(this._registryKey()); } catch(e) {}
                }
                try { localStorage.setItem(this._registryDayKey(), String(den)); } catch(e) {}
            }

            let changed = false;
            zeme.forEach(z => {
                const name = z.hrac;
                const idRasa = parseInt(z.id_rasa, 10);
                if (name && Number.isInteger(idRasa) && reg[name] !== idRasa) {
                    reg[name] = idRasa; changed = true;
                }
            });
            if (changed) {
                try { localStorage.setItem(this._registryKey(), JSON.stringify(reg)); } catch(e) {}
            }
        },

        _fetchRoster: async function(force) {
            if (!force) {
                const c = window.DarkElfUtils.Cache.get('api', 'alliance_roster');
                if (c) return c;
            }
            try {
                const doc = await window.DarkElfUtils.fetchPage('/aliance.asp');
                if (!doc) return window.DarkElfUtils.Cache.get('api', 'alliance_roster') || null;
                const names = [];
                doc.querySelectorAll('#tab_players_list tr').forEach(row => {
                    const a = row.querySelector('th a[target="mail"]');
                    if (!a) return;
                    const n = (a.textContent || '').replace(/\s+/g, ' ').trim();
                    if (n) names.push(n);
                });
                if (names.length === 0) return window.DarkElfUtils.Cache.get('api', 'alliance_roster') || null;
                window.DarkElfUtils.Cache.set('api', 'alliance_roster', names);
                return names;
            } catch(e) {
                console.warn('DarkElfUtils.AllianceAPI._fetchRoster:', e.message);
                return window.DarkElfUtils.Cache.get('api', 'alliance_roster') || null;
            }
        },
        _getRoster: function() {
            return window.DarkElfUtils.Cache.get('api', 'alliance_roster');
        },

        fetch: async function(force) {
            const map = await window.DarkElfUtils.MapAPI.fetch(null, force);
            if (map && map.zeme) this._updateRegistry(map.zeme, map.hlavicka && map.hlavicka.den);
            await this._fetchRoster(force);
            return this.getMembers();
        },

        getMembers: function() {
            const header = window.DarkElfUtils.MapAPI.getHeader();
            const cached = window.DarkElfUtils.Cache.get('api', 'map_json');
            if (!header || !cached || !cached.zeme) return [];

            if (!window.DarkElfUtils.MapAPI._patriPrihlasenemu(cached)) return [];
            const myAli = parseInt(header.id_aliance, 10);
            if (!myAli) return [];

            const byName = {};

            const jinde = new Set();

            cached.zeme.forEach(z => {
                if (parseInt(z.id_aliance, 10) !== myAli) { if (z.hrac) jinde.add(z.hrac); return; }
                const name = z.hrac;
                const idRasa = parseInt(z.id_rasa, 10);
                if (!name || !Number.isInteger(idRasa)) return;
                byName[name] = {
                    hrac: name,
                    id_rasa: idRasa,
                    race: window.DarkElfUtils.Races.byId(idRasa),
                    landless: false
                };
            });

            const roster = this._getRoster();
            if (Array.isArray(roster)) {
                const registry = this._getRegistry();
                roster.forEach(name => {
                    if (byName[name]) return;
                    if (jinde.has(name)) return;
                    const idRasa = registry[name];
                    if (!Number.isInteger(idRasa)) return;
                    byName[name] = {
                        hrac: name,
                        id_rasa: idRasa,
                        race: window.DarkElfUtils.Races.byId(idRasa),
                        landless: true
                    };
                });
            }
            return Object.values(byName);
        },

        getRaceCounts: function() {
            const members = this.getMembers();
            const byId = {};
            let donorTotal = 0, malokoloveCount = 0;
            members.forEach(m => {
                byId[m.id_rasa] = (byId[m.id_rasa] || 0) + 1;
                if (this.DONOR_IDS.includes(m.id_rasa)) donorTotal++;
                if (m.race && m.race.baseTurns <= 7) malokoloveCount++;
            });
            return { byId, donorTotal, malokoloveCount, total: members.length };
        },

        getDiscount: function(raceId, catKey) {
            const cat = this.DISCOUNT_CATS[catKey];
            if (!cat) { console.warn('DarkElfUtils.AllianceAPI.getDiscount: neznámá kategorie', catKey); return 0; }

            raceId = parseInt(raceId, 10);
            const race = window.DarkElfUtils.Races.byId(raceId);
            if (!race || race.baseTurns > 7) return 0;

            const counts = this.getRaceCounts();
            if ((counts.byId[cat.native] || 0) === 0) return 0;

            const isDonor  = this.DONOR_IDS.includes(raceId);
            const isNative = raceId === cat.native;
            const bonus = (counts.donorTotal - (isDonor ? 1 : 0)) * 5;
            const base  = isNative ? cat.base : 0;
            const cap   = isNative ? cat.capNative : cat.capOther;
            return Math.min(base + bonus, cap);
        },

        isStale: function() {
            return window.DarkElfUtils.MapAPI.isStale();
        }
    };

    window.DarkElfUtils.RoundsAPI = {
        _LS_KEY: 'de_rounds_remaining',

        save: function() {
            const el = document.getElementById('i3');
            if (!el) return null;
            const text = (el.innerHTML || el.textContent || '').replace(/&nbsp;/ig, '').replace(/\s+/g, '');
            const match = text.match(/(\d+)\/(\d+)/);
            if (!match) return null;
            const remaining = parseInt(match[2], 10) - parseInt(match[1], 10);
            localStorage.setItem(this._LS_KEY, remaining);
            return remaining;
        },

        get: function() {
            try {
                if (window.parent && window.parent.frames) {
                    for (let i = 0; i < window.parent.frames.length; i++) {
                        try {
                            const doc = window.parent.frames[i].document;
                            const el = doc && doc.getElementById('i3');
                            if (!el) continue;
                            const text = (el.innerHTML || el.textContent || '').replace(/&nbsp;/ig, '').replace(/\s+/g, '');
                            const match = text.match(/(\d+)\/(\d+)/);
                            if (match) return parseInt(match[2], 10) - parseInt(match[1], 10);
                        } catch(e) {}
                    }
                }
            } catch(e) {}
            const saved = localStorage.getItem(this._LS_KEY);
            return saved !== null ? parseInt(saved, 10) : null;
        }
    };

    window.DarkElfUtils.Prihlaseni = {
        _KLIC: 'de_prihlaseni',

        precti: function() {
            try { return JSON.parse(localStorage.getItem(this._KLIC)) || null; }
            catch (e) { return null; }
        },

        _zapis: function(stav) {
            try { localStorage.setItem(this._KLIC, JSON.stringify(stav)); }
            catch (e) { return; }
            this._ohlas(stav);
        },

        _ohlas: function(stav) {

            window.DarkElfUtils.Cache._zapomen();
            try { window.dispatchEvent(new CustomEvent('de-prihlaseni', { detail: stav || this.precti() })); }
            catch (e) {  }
        },

        vstupDoHry: function() {
            this._zapis({ ts: Date.now() });
        },

        ohlasHrace: function(id, zdroj) {
            if (id == null || id === '') return;
            id = String(id);
            const p = this.precti() || {};
            if (p.id !== id) {
                this._zapis({ ts: p.ts, id: id, tsId: Date.now(), zdroj: zdroj });
            }
            this._nahradJeCizi();
        },

        ohlasCiziSnimek: function(ciziId, zdroj) {
            const p = this.precti() || {};
            if (p.id) return;
            ciziId = String(ciziId);
            if (p.ciziId !== ciziId) {
                this._zapis(Object.assign({}, p, { ciziId: ciziId, tsCizi: Date.now(), zdroj: zdroj }));
            }
            this._nahradJeCizi();
        },

        _nahradJeCizi: function() {
            const M = window.DarkElfUtils.MapAPI;
            if (M._stavSnimku(window.DarkElfUtils.Cache.get('api', 'map_json')) === 'cizi') {
                M.fetch().catch(function() {  });
            }

        },

        _nahradSnimek: function(api, klic, stahni) {
            if (api._nahrazovani) return api._nahrazovani;
            const cekej = (ms) => new Promise(r => setTimeout(r, ms));
            const POKUSU = 3;
            api._nahrazovani = (async () => {
                try {
                    for (let pokus = 1; pokus <= POKUSU; pokus++) {
                        const zbyva = api._RATE_LIMIT_MS - (Date.now() - api._lastFetchTime);
                        if (zbyva > 0) await cekej(zbyva);

                        const cached = window.DarkElfUtils.Cache.get('api', klic);
                        if (cached && api._patriPrihlasenemu(cached)) return cached;

                        const v = await stahni();
                        if (v.data) return v.data;
                        if (!v.chyba) break;
                        if (pokus < POKUSU) {
                            const s = Number(v.retryAfter);
                            await cekej((Number.isFinite(s) && s > 0 ? s : 1) * 1000 + Math.random() * 500);
                        }
                    }
                    console.warn('DarkElfUtils: snímek ' + klic + ' předchozího hráče se nepodařilo nahradit, vracím null');
                    return null;
                } finally {
                    api._nahrazovani = null;
                }
            })();
            return api._nahrazovani;
        },

        mojeZemNaMape: function(doc) {
            const lands = (doc || document).querySelectorAll('.land[data-id_player]');
            for (const land of lands) {
                const img = land.querySelector('img[src*="images/v/"]');
                if (img && /\/v\/\d+a\.gif$/i.test(img.getAttribute('src') || '')) {
                    const hrac = land.getAttribute('data-id_player');
                    if (hrac) return { id: parseInt(land.getAttribute('data-id'), 10), hrac: hrac };
                }
            }
            return null;
        },

        zemeZCentraly: function(doc) {
            const ids = [];
            (doc || document).querySelectorAll('td.pen').forEach(function(td) {
                const tr = td.closest('tr');
                const a = tr && tr.querySelector('a[href*="e.asp?id="]');
                const m = a && (a.getAttribute('href') || '').match(/e\.asp\?id=(\d+)/);
                if (m) ids.push(parseInt(m[1], 10));
            });
            return ids;
        },

        _overCentralu: function(doc) {
            const ids = this.zemeZCentraly(doc);
            const snimek = window.DarkElfUtils.Cache.get('api', 'map_json');
            if (!ids.length || !snimek || !snimek.hlavicka || !Array.isArray(snimek.zeme)) return;
            const idSnimku = String(snimek.hlavicka.id_hrace == null ? '' : snimek.hlavicka.id_hrace);
            if (!idSnimku) return;
            let vSnimku = 0, sedi = 0;
            ids.forEach(function(id) {
                const z = snimek.zeme.find(function(x) { return x.id === id; });
                if (!z) return;
                vSnimku++;
                if (String(z.id_hrac) === idSnimku) sedi++;
            });
            if (!vSnimku) return;
            if (sedi * 2 > vSnimku) this.ohlasHrace(idSnimku, 'centrala');
            else if (sedi === 0) this.ohlasCiziSnimek(idSnimku, 'centrala');

        },

        _priNacteni: function() {
            const cesta = (window.location.pathname || '').toLowerCase();
            if (cesta === '/world.htm') { this.vstupDoHry(); return; }

            const self = this;
            window.addEventListener('storage', function(e) {
                if (e.key === self._KLIC) self._ohlas();
            });

            const moje = this.mojeZemNaMape(document);
            if (moje) this.ohlasHrace(moje.hrac, 'mapa');
            else if (cesta === '/centrala.asp') this._overCentralu(document);
        }
    };

    window.DarkElfUtils.Mereni = {
        KLIC: 'de_mereni',
        KLIC_LOG: 'de_mereni_log',
        MAX_RADKU: 300,
        _on: null,
        _zaznamy: [],
        _timer: null,

        zapnuto: function() {
            if (this._on === null) {
                try { this._on = (localStorage.getItem(this.KLIC) === '1'); }
                catch (e) { this._on = false; }
            }
            return this._on;
        },

        usek: function(nazev) {
            if (!this.zapnuto()) return function() {};
            const t0 = performance.now();
            const self = this;
            return function() { self._pridej(nazev, performance.now() - t0); };
        },

        _pridej: function(nazev, ms) {
            this._zaznamy.push({ nazev: nazev, ms: Math.round(ms) });

            if (this._timer) clearTimeout(this._timer);
            this._timer = setTimeout(this.vypis.bind(this), 2000);
        },

        _kde: function() {
            try { return (location.pathname.split('/').pop() || 'index') + location.search; }
            catch (e) { return '?'; }
        },

        vypis: function() {
            this._timer = null;
            if (!this._zaznamy.length) return;
            let celkem = 0;
            this._zaznamy.forEach(z => { celkem += z.ms; });
            const hlavicka = '[DE měření] ' + this._kde() + ' — součet úseků ' + celkem + ' ms';
            const radky = this._zaznamy.map(z => '    ' + String(z.ms).padStart(6) + ' ms  ' + z.nazev);
            console.log([hlavicka].concat(radky).join('\n'));
            try {
                const cas = new Date().toLocaleTimeString('cs-CZ');
                const stary = (localStorage.getItem(this.KLIC_LOG) || '').split('\n').filter(Boolean);
                const nove = stary.concat([cas + ' ' + hlavicka]).concat(radky);
                localStorage.setItem(this.KLIC_LOG, nove.slice(-this.MAX_RADKU).join('\n'));
            } catch (e) {  }
            this._zaznamy = [];
        }
    };

    window.DarkElfUtils.Net = {
        _count: 0,
        _hideTimer: null,

        _el: function() {
            if (!document.body) return null;
            let el = document.getElementById('de-net-indicator');
            if (!el) {
                el = document.createElement('div');
                el.id = 'de-net-indicator';

                el.style.cssText = 'position:fixed;right:6px;bottom:6px;left:auto;top:auto;width:auto;height:auto;z-index:2147483647;'
                    + 'background:rgba(20,10,0,0.92);border:1px solid #b8860b;border-radius:4px;'
                    + 'color:#ffcc44;font:bold 11px sans-serif;padding:4px 8px;pointer-events:none;'
                    + 'box-shadow:0 2px 8px rgba(0,0,0,0.6);white-space:nowrap;display:none;';
                document.body.appendChild(el);
            }
            return el;
        },

        start: function(label) {
            this._count++;
            if (this._hideTimer) { clearTimeout(this._hideTimer); this._hideTimer = null; }
            const el = this._el();
            if (!el) return;
            el.textContent = '⏳ Načítám data…' + (this._count > 1 ? ' (' + this._count + ')' : '');
            el.title = 'Skript stahuje herní data. Počkej s klikáním na akce v zemích.'
                + (label ? '\n' + label : '');
            el.style.display = 'block';
        },

        end: function() {
            this._count = Math.max(0, this._count - 1);
            const el = this._el();
            if (!el) return;
            if (this._count > 0) {
                el.textContent = '⏳ Načítám data…' + (this._count > 1 ? ' (' + this._count + ')' : '');
                return;
            }

            this._hideTimer = setTimeout(() => {
                if (this._count === 0) el.style.display = 'none';
            }, 250);
        }
    };

    window.DarkElfUtils.RoundGuard = {
        _LS_KEY: 'de_round_guard',
        _TTL_MS: 6 * 60 * 60 * 1000,

        _league: function() {
            try { return window.DarkElfUtils.getLeague() || 'ALL'; } catch(e) { return 'ALL'; }
        },

        _currentDay: function() {
            try {
                const h = window.DarkElfUtils.MapAPI.getHeader();
                return h && h.den != null ? parseInt(h.den, 10) : null;
            } catch(e) { return null; }
        },

        _readAll: function() {
            try { return JSON.parse(localStorage.getItem(this._LS_KEY)) || {}; }
            catch(e) { return {}; }
        },

        _writeAll: function(obj) {
            try { localStorage.setItem(this._LS_KEY, JSON.stringify(obj)); } catch(e) {}
        },

        set: function(key, opts) {
            if (!key) return;
            opts = opts || {};
            const all = this._readAll();
            const lg = this._league();
            if (!all[lg]) all[lg] = {};
            all[lg][key] = {
                label: opts.label || key,
                level: opts.level || 'warn',
                message: opts.message || '',
                verify: opts.verify || null,
                day: this._currentDay(),
                ts: Date.now()
            };
            this._writeAll(all);
        },

        clear: function(key) {
            const all = this._readAll();
            const lg = this._league();
            if (all[lg] && all[lg][key]) {
                delete all[lg][key];
                if (Object.keys(all[lg]).length === 0) delete all[lg];
                this._writeAll(all);
            }
        },

        list: function() {
            const all = this._readAll();
            const lg = this._league();
            const bucket = all[lg];
            if (!bucket) return [];
            const day = this._currentDay();
            const now = Date.now();
            const out = [];
            let changed = false;
            for (const key in bucket) {
                const rec = bucket[key];
                const staleDay = (day != null && rec.day != null && rec.day !== day);
                const staleTtl = (rec.ts != null && (now - rec.ts) > this._TTL_MS);
                if (staleDay || staleTtl) { delete bucket[key]; changed = true; continue; }
                out.push(Object.assign({ key: key }, rec));
            }
            if (changed) {
                if (Object.keys(bucket).length === 0) delete all[lg];
                this._writeAll(all);
            }
            return out;
        },

        check: function() {
            const recs = this.list();
            if (recs.length === 0) return null;
            const hasBlock = recs.some(r => r.level === 'block');
            const labels = recs.map(r => r.label);
            const messages = recs.map(r => r.message).filter(Boolean);
            return {
                level: hasBlock ? 'block' : 'warn',
                labels: labels,
                text: labels.map(l => l + '!').join(' '),
                message: messages.join(' ')
            };
        },

        checkFresh: async function() {
            const recs = this.list().filter(r => r.verify && r.verify.kind === 'volneDomy');
            if (recs.length) {
                let stav = null;
                try {
                    stav = this._volneDomy(await window.DarkElfUtils.fetchPage(window.DarkElfUtils.AutoDomyAPI.URL));
                } catch (e) {
                    console.debug('[RoundGuard] ověření domů selhalo', e && e.message);
                }
                if (stav && stav.size) {
                    recs.forEach(r => {
                        const zbyva = {};
                        const jmena = [];
                        for (const id in (r.verify.lands || {})) {
                            const l = r.verify.lands[id];
                            const z = stav.get(parseInt(id, 10));
                            const potreba = z && z.pribude != null ? z.pribude : l.need;
                            if (z && z.volne >= potreba) continue;
                            zbyva[id] = z ? { name: l.name, need: potreba } : l;
                            jmena.push(l.name || ('#' + id));
                        }
                        if (!jmena.length) {
                            this.clear(r.key);
                        } else {
                            this.set(r.key, {
                                label: r.label, level: r.level,
                                message: jmena.length + ' z.: přírůstek > volné domy (dokup domů: ' + jmena.join(', ') + ')',
                                verify: { kind: 'volneDomy', lands: zbyva }
                            });
                        }
                    });
                }
            }
            return this.check();
        },

        _volneDomy: function(doc) {
            const out = new Map();
            const zeme = window.DarkElfUtils.AutoDomyAPI.parse(doc);
            Object.keys(zeme).forEach(id => {
                const z = zeme[id];
                if (z.volne != null) out.set(parseInt(id, 10), { volne: z.volne, pribude: z.pribude });
            });
            return out;
        }
    };

    window.DarkElfUtils.AutoDomyAPI = {
        URL: '/auto_domy.asp',

        parse: function(doc) {
            const out = {};
            if (!doc || !doc.querySelectorAll) return out;
            const ted = Date.now();
            doc.querySelectorAll('form[name="form_domy"] table tr').forEach(tr => {
                const a = tr.querySelector('a[href^="e.asp?id="]');
                const m = a && (a.getAttribute('href') || '').match(/id=(\d+)/);
                if (!m) return;
                const id = parseInt(m[1], 10);
                const rec = { id: id, name: (a.textContent || '').trim(),
                              domu: null, volne: null, obyvatel: null, pribude: null,
                              war1: null, war2: null, war3: null, at: ted };

                for (let t = 1; t <= 3; t++) {
                    const odkaz = tr.querySelector('a[href*="a.asp?f=' + t + '"]');
                    if (!odkaz) continue;
                    const n = (odkaz.textContent || '').match(/\d+/g);
                    rec['war' + t] = n ? n.reduce((s, x) => s + parseInt(x, 10), 0) : 0;
                }

                const plus = tr.querySelector('span[style*="color:#33AA33"]');
                const pm = plus && (plus.textContent || '').match(/\+\s*(\d+)/);
                if (pm) rec.pribude = parseInt(pm[1], 10);

                const hSpan = doc.getElementById('es' + id + 'h');
                if (hSpan) {
                    const dv = parseInt((hSpan.textContent || '').replace(/\D/g, ''), 10);
                    if (!isNaN(dv)) rec.domu = dv;
                    const bunka = hSpan.closest('td');
                    if (bunka) {
                        const vm = (bunka.textContent || '').match(/\((\d+)\)/);
                        if (vm) rec.volne = parseInt(vm[1], 10);
                        const vedle = bunka.nextElementSibling;
                        const om = vedle && (vedle.textContent || '').match(/\d+/);
                        if (om) rec.obyvatel = parseInt(om[0], 10);
                    }
                }
                out[id] = rec;
            });
            return out;
        },

        fetch: async function() {
            let doc = null;
            try { doc = await window.DarkElfUtils.fetchPage(this.URL); }
            catch (e) { console.warn('DarkElfUtils.AutoDomyAPI.fetch:', e && e.message); return null; }
            return doc ? this.parse(doc) : null;
        }
    };

    window.DarkElfUtils.Growth = {
        RESERVE_ENTI: 0.1,
        RESERVE_DEFAULT: 0.2,

        oneTurn: function(P, rate, granary, grove) {
            let g = Math.floor(P / 10) + 2;
            if (granary) g += 4;
            if (grove) g += 2;
            return Math.floor(g * rate / 2);
        },

        project: function(inhab, rate, granaryFromTurn, grove, turns, free) {
            let sim = inhab;
            const capped = (free != null);
            for (let i = 1; i <= turns; i++) {
                if (capped && free <= 0) break;
                let g = this.oneTurn(sim, rate, i >= granaryFromTurn, grove);
                if (capped) { if (g > free) g = free; free -= g; }
                sim += g;
            }
            return sim;
        },

        reserveForRace: function(race) {
            const enti = (typeof race === 'string')
                ? (race === 'Enti')
                : !!(race && (race.key === 'ents' || race.cz === 'Enti'));
            return enti ? this.RESERVE_ENTI : this.RESERVE_DEFAULT;
        },

        maxVerb: function(projInhab, houses, buy, race) {
            return Math.max(0, Math.floor(projInhab - this.reserveForRace(race) * (houses + buy)));
        },

        housePrice: function(currentHouses, buy, weather) {
            let total = 0;
            for (let c = 0; c < buy; c++) {
                total += Math.floor((60 + Math.pow((currentHouses + 1 + c) / 9, 2)) * weather * 100 / 10000);
            }
            return total;
        }
    };

    function spocitejUtok(t1, t2, t3, o) {
        const a = o.utoky;
        let utok = (t1 * a[0]) + (t2 * a[1]) + (t3 * a[2]);
        utok = Math.floor(utok * ((100 + o.heroPct) / 100));
        utok += o.heroAbs;
        if (o.modlitebna && utok >= 100) utok += 30;
        if (o.katapult && utok >= 200) utok += 60;
        const koef = 1 + (o.cesty ? 0.05 : 0) + (o.arena ? 0.10 : 0);
        utok = Math.floor(utok * koef);
        if (o.postih) utok = Math.round(utok * 0.7);
        if (o.knight) utok = utok * 1.1;
        return Math.floor(utok);
    }

    window.DarkElfUtils.Utok = {
        sila: function(pocty, o) { return spocitejUtok(pocty[0], pocty[1], pocty[2], o); }
    };

    window.DarkElfUtils.NeutralAPI = {
        SESTKA_SILA: 6,
        SESTKA_OBRANA: 5,
        MAG_SILA: 8,
        MAG_OBRANA: 4,

        DOMU_MIN: 48,

        OBYV_ZAKLAD: 10,

        STROP_SESTEK: 6,
        STROP_MAGU: 2,

        jeNeutralka: function(z) {
            return !!z && !z.hrac && z.min_utok != null && z.land_power > 0;
        },

        kandidati: function(z) {
            const out = [];
            const sila = z.land_power;
            const bonus = z.bonus_obrana || 0;
            for (let sestek = 0; sestek * this.SESTKA_SILA <= sila; sestek++) {
                const zbytek = sila - sestek * this.SESTKA_SILA;
                if (zbytek % this.MAG_SILA) continue;
                const magu = zbytek / this.MAG_SILA;
                const obrana = Math.floor(
                    (sestek * this.SESTKA_OBRANA + magu * this.MAG_OBRANA) * (1 + bonus / 100));
                out.push({ sestek: sestek, magu: magu, obyvatel: z.min_utok - obrana - 1 });
            }
            return out;
        },

        slozeni: function(z, den) {
            if (!this.jeNeutralka(z)) return null;
            const vsichni = this.kandidati(z);

            if (z.spehnora != null) {
                const sedi = vsichni.filter(k => k.obyvatel === z.spehnora);

                if (sedi.length !== 1) return null;
                return { sestek: sedi[0].sestek, magu: sedi[0].magu,
                         obyvatel: sedi[0].obyvatel, zdroj: 'spehnora' };
            }

            if (den == null || isNaN(den)) return null;

            const strop = this.OBYV_ZAKLAD + den;
            for (let i = 0; i < vsichni.length; i++) {
                const k = vsichni[i];
                if (k.obyvatel > strop) continue;

                if (k.sestek > den * 2 + this.STROP_SESTEK) return null;
                if (k.magu > den * 2 + this.STROP_MAGU) return null;
                return { sestek: k.sestek, magu: k.magu, obyvatel: k.obyvatel, zdroj: 'den' };
            }
            return null;
        },

        duvod: function(z, den) {
            if (!this.jeNeutralka(z)) return 'neni-neutralka';
            if (this.slozeni(z, den)) return 'ok';
            if (z.spehnora != null) return 'spehnora-nesedi';
            if (den == null || isNaN(den)) return 'bez-dne';
            return 'odlogla';
        },

        moznosti: function(z, den) {
            if (!this.jeNeutralka(z)) return [];
            return this.kandidati(z)
                .filter(k => k.obyvatel >= 0)
                .map(k => {
                    const domku = Math.max(this.DOMU_MIN, k.sestek + k.magu + k.obyvatel);
                    return { sestek: k.sestek, magu: k.magu, obyvatel: k.obyvatel,
                             domku: domku, mo: Math.floor(3 * k.magu * k.magu / domku) };
                })
                .sort((a, b) => a.mo - b.mo);
        },

        mo: function(z, den) {
            const s = this.slozeni(z, den);
            if (!s) return null;
            const domku = Math.max(this.DOMU_MIN, s.sestek + s.magu + s.obyvatel);
            const vez = window.DarkElfUtils.parseTower(z.img_vez);
            const zaklad = s.magu > 0 ? (3 * s.magu * s.magu / domku) : 0;
            const mo = Math.floor(zaklad * (vez ? (vez.magMul || 1) : 1) + (vez ? (vez.magAdd || 0) : 0));
            return { mo: mo, magu: s.magu, sestek: s.sestek, obyvatel: s.obyvatel,
                     domku: domku, vez: vez, zdroj: s.zdroj };
        }
    };

    window.DarkElfUtils.Spells = {

        LIST: {

            'Magický štít':        { cena: 30,     typ: 'zlute' },
            'Mana na zlato':       { cena: 60,     typ: 'zlute' },
            'Spokojenost':         { cena: 80,     typ: 'zlute' },
            'Magický štít velký':  { cena: 90,     typ: 'zlute' },
            'Příznivé počasí':     { cena: 100,    typ: 'zlute' },
            'Pás zmatení':         { cena: 100,    typ: 'zlute' },
            'Magické klima':       { cena: 150,    typ: 'zlute' },
            'Požehnání':           { cena: 200,    typ: 'zlute' },
            'Vojenský štít':       { cena: 200,    typ: 'zlute' },
            'Vojenský štít velký': { cena: 400,    typ: 'zlute' },

            'Ukrást peníze':       { cena: 30,     typ: 'cervene' },
            'Ukrást manu':         { cena: 30,     typ: 'cervene' },
            'Nespokojenost':       { cena: 40,     typ: 'cervene' },
            'Krupobití':           { cena: 50,     typ: 'cervene' },
            'Magický vír':         { cena: 50,     typ: 'cervene' },
            'Kletba':              { cena: 100,    typ: 'cervene' },
            'Dvojitá kletba':      { cena: 190,    typ: 'cervene' },
            'Blesk':               { cena: 200,    typ: 'cervene' },
            'Bouře':               { cena: 250,    typ: 'cervene' },
            'Černá smrt':          { cena: 350,    typ: 'cervene' },
            'Smrtící démon':       { cena: 600,    typ: 'cervene' },
            'Zemětřesení':         { cena: 800,    typ: 'cervene' },
            'Uragán':              { cena: 1500,   typ: 'cervene' },
            'Démon kamene':        { cena: 4000,   typ: 'cervene' },
            'Démon magie':         { cena: 5000,   typ: 'cervene' },
            'Soudný den':          { cena: 100000, typ: 'cervene' },

            'Magický šíp':         { cena: 20,   typ: 'cervene', rasa: 'Lidé' },
            'Strach':              { cena: 50,   typ: 'cervene', rasa: 'Barbaři' },
            'Magické oko':         { cena: 50,   typ: 'zlute',   rasa: 'Hobiti' },
            'Nápoj lásky':         { cena: 60,   typ: 'zlute',   rasa: 'Enti' },
            'Děs obyvatelstva':    { cena: 100,  typ: 'cervene', rasa: 'Skuruti' },
            'Odražeč štítů':       { cena: 100,  typ: 'cervene', rasa: 'Temní elfové' },
            'Neovlivnitelnost':    { cena: 120,  typ: 'zlute',   rasa: 'Trpaslíci' },
            'Uzdravení':           { cena: 125,  typ: 'zlute',   rasa: 'Elfové' },
            'Povodeň':             { cena: 200,  typ: 'cervene', rasa: 'Skřeti' },
            'Zasypání':            { cena: 800,  typ: 'cervene', rasa: 'Mágové' },
            'Zmrtvýchvstání':      { cena: 1200, typ: 'zlute',   rasa: 'Nekromanti' }
        },

        ALIAS: {
            'spoko':   'Spokojenost',
            'nespo':   'Nespokojenost',
            'des':     'Děs obyvatelstva',
            'neovl':   'Neovlivnitelnost',
            'pozehn':  'Požehnání',
            'klima':   'Magické klima',
            'pocasi':  'Příznivé počasí',
            'oko':     'Magické oko',

            'smd':     'Smrtící démon',
            'cs':      'Černá smrt',
            'pz':      'Pás zmatení',
            'msv':     'Magický štít velký',
            'pozeh':   'Požehnání',

            'vsv':        'Vojenský štít velký',
            'vvs':        'Vojenský štít velký',
            'priznivko':  'Příznivé počasí',
            'krupky':     'Krupobití',
            'k':          'Kletba',
            'dk':         'Dvojitá kletba',
            'neovlivko':  'Neovlivnitelnost',
            'uzdravko':   'Uzdravení',
            'zmrtko':     'Zmrtvýchvstání',

            'vir':        'Magický vír',

            'napoj':      'Nápoj lásky',
            'pp':         'Příznivé počasí',
            'vms':        'Magický štít velký',

            'pas':        'Pás zmatení'
        },

        ZKRATKA: {
            'Spokojenost':         'spoko',
            'Nespokojenost':       'nespo',
            'Děs obyvatelstva':    'des',
            'Neovlivnitelnost':    'neovlivko',
            'Požehnání':           'Požeh',
            'Příznivé počasí':     'příznivko',
            'Magické oko':         'oko',
            'Krupobití':           'krupky',
            'Kletba':              'K',
            'Dvojitá kletba':      'DK',
            'Uzdravení':           'uzdrávko',
            'Zmrtvýchvstání':      'zmrtko',

            'Smrtící démon':       'SmD',
            'Černá smrt':          'ČS',
            'Magický štít velký':  'MŠV',
            'Nápoj lásky':         'nápoj',
            'Vojenský štít velký': 'VŠV',
            'Pás zmatení':         'PZ',
            'Magický vír':         'vír'
        },

        OSY: {
            'Spokojenost':      { porodnost:  1 },
            'Příznivé počasí':  { zlato:      1 },
            'Magické klima':    { mana:       1 },
            'Požehnání':        { porodnost:  1, zlato:  1, mana:  1 },
            'Nespokojenost':    { porodnost: -1 },
            'Krupobití':        { zlato:     -1 },
            'Magický vír':      { mana:      -1 },
            'Kletba':           { porodnost: -1, zlato: -1, mana: -1 },
            'Dvojitá kletba':   { porodnost: -2, zlato: -2, mana: -2 }
        },

        DRZI_OSU:  { 'Neovlivnitelnost': ['porodnost'] },
        LECI_OSU:  { 'Uzdravení': ['zlato', 'mana'] },

        kroky: function(nazev) {
            return this.OSY[nazev] || null;
        },

        KATEGORIE: [

            { nazev: 'Nejčastější',   kouzla: ['Spokojenost'] },
            { nazev: 'Nejčastější',   kouzla: ['Nespokojenost'] },
            { nazev: 'Hospodářské',   kouzla: ['Mana na zlato', 'Příznivé počasí', 'Magické klima',
                                               'Požehnání', 'Krupobití', 'Magický vír',
                                               'Kletba', 'Dvojitá kletba'] },
            { nazev: 'Obranné',       kouzla: ['Magický štít', 'Magický štít velký', 'Pás zmatení',
                                               'Vojenský štít', 'Vojenský štít velký'] },
            { nazev: 'Zlodějské',     kouzla: ['Ukrást peníze', 'Ukrást manu'] },
            { nazev: 'Destruktivní',  kouzla: ['Blesk', 'Bouře', 'Černá smrt', 'Smrtící démon',
                                               'Zemětřesení', 'Uragán', 'Démon kamene',
                                               'Démon magie', 'Soudný den'] }
        ],

        kategorie: function(nazev) {
            for (let i = 0; i < this.KATEGORIE.length; i++) {
                const j = this.KATEGORIE[i].kouzla.indexOf(nazev);
                if (j > -1) return { skupina: i, poradi: j, nazev: this.KATEGORIE[i].nazev };
            }

            const rasova = Object.keys(this.LIST).indexOf(nazev);
            return { skupina: this.KATEGORIE.length,
                     poradi: rasova > -1 ? rasova : 999,
                     nazev: 'Speciální' };
        },

        zkratka: function(nazev) {
            return this.ZKRATKA[nazev] || nazev;
        },

        norm: function(text) {
            return String(text == null ? '' : text)
                .toLowerCase()
                .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
                .replace(/_/g, ' ')
                .replace(/\s+/g, ' ')
                .trim();
        },

        _index: null,
        _build: function() {
            if (this._index) return this._index;
            const idx = {};
            for (const nazev in this.LIST) idx[this.norm(nazev)] = nazev;
            for (const zkratka in this.ALIAS) idx[this.norm(zkratka)] = this.ALIAS[zkratka];
            this._index = idx;
            return idx;
        },

        byName: function(text) {
            const t = this.norm(text);
            if (!t) return null;
            const idx = this._build();

            let klic = null;
            if (idx[t]) {
                klic = t;
            } else {
                for (const k in idx) {
                    if (t.indexOf(k) !== 0) continue;

                    const dalsi = t.charAt(k.length);
                    if (dalsi && /[^\W\d_]/u.test(dalsi)) continue;
                    if (!klic || k.length > klic.length) klic = k;
                }
            }
            if (!klic) return null;

            const nazev = idx[klic];
            const info = this.LIST[nazev];

            const raw = String(text == null ? '' : text);
            let zbytekRaw = '';
            for (let i = 1; i <= raw.length; i++) {
                if (this.norm(raw.slice(0, i)) === klic) { zbytekRaw = raw.slice(i).trim(); break; }
            }

            return {
                nazev: nazev,
                cena: info.cena,
                typ: info.typ,
                rasa: info.rasa || null,
                zbytek: t.slice(klic.length).trim(),
                zbytekRaw: zbytekRaw
            };
        },

        maSlevu: function(nazev) {
            const info = this.LIST[nazev];
            return !!info && info.typ === 'zlute';
        },

        slevaRozsah: function(mojeRasaId) {
            const out = { nejlepsi: 0, moje: 0, dostupne: false };
            try {
                const counts = window.DarkElfUtils.AllianceAPI.getRaceCounts();
                if (!counts || !counts.total) return out;
                out.dostupne = true;
                for (const id in counts.byId) {
                    const d = window.DarkElfUtils.AllianceAPI.getDiscount(parseInt(id, 10), 'spells');
                    if (d > out.nejlepsi) out.nejlepsi = d;
                }
                if (mojeRasaId != null) {
                    out.moje = window.DarkElfUtils.AllianceAPI.getDiscount(parseInt(mojeRasaId, 10), 'spells');
                }
            } catch (e) {  }
            return out;
        }
    };

    window.DarkElfUtils.SpellsCastAPI = {
        URL: '/spells_list.asp?sort=1',
        _CACHE: 'spells_cast',

        _idZOdkazu: function(a, klic) {
            const m = String((a && a.getAttribute('href')) || '').match(new RegExp(klic + '=(\\d+)'));
            return m ? parseInt(m[1], 10) : null;
        },

        parse: function(doc) {
            const out = { clenove: [], kouzla: [] };
            if (!doc || !doc.querySelectorAll) return out;
            const cist = (el) => String((el && el.textContent) || '').replace(/\s+/g, ' ').trim();

            doc.querySelectorAll('p').forEach(p => {
                const a = p.querySelector('a[href*="id_player="]');
                if (!a) return;
                const m = cist(p).match(/:\s*(\d+)\s*\/\s*(\d+),\s*s[íi]la:\s*(\d+)\s*-\s*(\d+)/i);
                if (!m) return;
                out.clenove.push({
                    jmeno: cist(a), id: this._idZOdkazu(a, 'id_player'),
                    seslano: parseInt(m[1], 10), celkem: parseInt(m[2], 10),
                    silaMin: parseInt(m[3], 10), silaMax: parseInt(m[4], 10)
                });
            });

            let kouzlic = null, kouzlicId = null, cil = null, cilId = null, samSobe = false;
            doc.querySelectorAll('th, p, span').forEach(el => {
                if (el.tagName === 'TH') {
                    if (!/Kouzla\s+vl[áa]dce/i.test(cist(el))) return;
                    const a = el.querySelector('a[href*="id_player="]');
                    kouzlic = a ? cist(a) : null;
                    kouzlicId = a ? this._idZOdkazu(a, 'id_player') : null;
                    cil = null; cilId = null; samSobe = false;
                    return;
                }
                if (el.tagName === 'P') {
                    const a = el.querySelector('a[href*="id_player_dest="]');
                    if (!a) return;
                    cil = cist(a);
                    cilId = this._idZOdkazu(a, 'id_player_dest');
                    samSobe = /s[áa]m\s+sob[ěe]/i.test(cist(el));
                    return;
                }

                const aZem = el.querySelector && el.querySelector(':scope > a[href*="spells_list.asp?l="]');
                if (!aZem) return;

                let zbytek = '';
                for (let n = aZem.nextSibling; n; n = n.nextSibling) zbytek += (n.textContent || '');
                const m = zbytek.replace(/\s+/g, ' ').match(/^\s*-\s*(.+?):\s*(-?\d+)/);
                if (!m) return;

                const info = window.DarkElfUtils.Spells.byName(m[1]);
                out.kouzla.push({
                    kouzlic: kouzlic, kouzlicId: kouzlicId,
                    cil: cil, cilId: cilId, samSobe: samSobe,
                    zeme: cist(aZem), zemeId: this._idZOdkazu(aZem, 'l'),
                    kouzlo: info ? info.nazev : m[1].trim(),
                    typ: info ? info.typ : null,
                    sila: parseInt(m[2], 10)
                });
            });
            return out;
        },

        fetch: async function(force) {
            const C = window.DarkElfUtils.Cache;
            if (!force) {
                const c = C.get('api', this._CACHE);
                if (c) return c;
            }
            const nahrada = () => {
                const c = C.get('api', this._CACHE);
                return c ? Object.assign({}, c, { stara: true }) : null;
            };
            try {
                const doc = await window.DarkElfUtils.fetchPage(this.URL);
                if (!doc) return nahrada();
                const data = this.parse(doc);

                if (!data.kouzla.length && !data.clenove.length) return nahrada();
                data.cas = Date.now();

                C.set('api', this._CACHE, data);
                return data;
            } catch (e) {
                console.warn('DarkElfUtils.SpellsCastAPI.fetch:', e.message);
                return nahrada();
            }
        },

        get: function() { return window.DarkElfUtils.Cache.get('api', this._CACHE); }
    };

    window.DarkElfUtils.AttacksAPI = {
        URL: '/attacks_list.asp?id_player=all',
        _CACHE: 'attacks',

        DOBYVACNY: 4,
        PRESUN: 1,

        _cislo: function(v) {
            const t = String(v == null ? '' : v).trim();
            return /^\d+$/.test(t) ? parseInt(t, 10) : null;
        },

        _bezDiakritiky: function(t) {
            return String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        },

        _smer: function(td) {
            let t = '';
            for (let n = td.firstChild; n; n = n.nextSibling) {
                if (n.nodeName === 'BR') break;
                t += (n.textContent || '');
            }
            const cist = (x) => String(x).replace(/\s+/g, ' ').trim();
            const i = t.indexOf('=>');
            if (i < 0) return { odkud: '', kam: cist(t) };
            return { odkud: cist(t.slice(0, i)), kam: cist(t.slice(i + 2)) };
        },

        parse: function(doc) {
            const out = { utoky: [] };
            if (!doc || !doc.querySelectorAll) return out;
            doc.querySelectorAll('td[id_attack]').forEach(td => {
                const zemeId = this._cislo(td.getAttribute('id_to'));
                if (zemeId == null) return;
                const obranceId = this._cislo(td.getAttribute('id_defender'));
                const smer = this._smer(td);
                out.utoky.push({
                    id: this._cislo(td.getAttribute('id_attack')),
                    typ: this._cislo(td.getAttribute('id_type')),
                    typNazev: String(td.getAttribute('localized_name') || '').trim(),
                    utocnik: String(td.getAttribute('name_attacker') || '').trim(),
                    utocnikId: this._cislo(td.getAttribute('id_attacker')),
                    obrance: String(td.getAttribute('name_defender') || '').trim(),
                    obranceId: obranceId,
                    neutral: obranceId == null,
                    zemeId: zemeId,
                    zeme: smer.kam,
                    odkudId: this._cislo(td.getAttribute('id_from')),
                    odkud: smer.odkud,
                    sila: this._cislo(td.getAttribute('power')) || 0
                });
            });
            return out;
        },

        dobyvaneZeme: function(data) {
            const out = {};
            ((data && data.utoky) || []).forEach(u => {
                if (u.typ !== this.DOBYVACNY) return;
                (out[u.zemeId] = out[u.zemeId] || []).push(u);
            });
            return out;
        },

        _jeToOnaStranka: function(doc) {
            return this._bezDiakritiky((doc && doc.title) || '').indexOf('seznam vsech utok') > -1;
        },

        fetch: async function(force) {
            const C = window.DarkElfUtils.Cache;
            if (!force) {
                const c = C.get('api', this._CACHE);
                if (c) return c;
            }
            try {
                const doc = await window.DarkElfUtils.fetchPage(this.URL);
                if (!doc) return C.get('api', this._CACHE) || null;
                const data = this.parse(doc);

                if (!data.utoky.length && !this._jeToOnaStranka(doc)) {
                    return C.get('api', this._CACHE) || null;
                }
                C.set('api', this._CACHE, data);
                return data;
            } catch (e) {
                console.warn('DarkElfUtils.AttacksAPI.fetch:', e.message);
                return C.get('api', this._CACHE) || null;
            }
        },

        get: function() { return window.DarkElfUtils.Cache.get('api', this._CACHE); }
    };

    window.DarkElfUtils.BuildingsAPI = {
        URL: '/buildings_list.asp',
        TTL: 60,
        HAJ: 123,

        parse: function(doc) {
            const out = { zeme: [], stavby: {}, odkazu: 0, ikon: 0, ikonSeSrc: 0, slepa: true };
            if (!doc || !doc.querySelectorAll) return out;
            const zem = (cid) => {
                if (!out.stavby[cid]) { out.stavby[cid] = []; out.zeme.push(cid); }
                return out.stavby[cid];
            };
            const pridej = (cid, bid) => { const s = zem(cid); if (s.indexOf(bid) === -1) s.push(bid); };
            const postaveno = (img) => {
                const file = img ? ((img.getAttribute('src') || '').split('/').pop() || '') : '';
                return !!file && !file.startsWith('g');
            };

            const odkazy = doc.querySelectorAll('a[href*="b.asp"][href*="id_s="]');
            const ikony = doc.querySelectorAll('img[id^="St"]');
            out.odkazu = odkazy.length;
            out.ikon = ikony.length;
            ikony.forEach(i => { if ((i.getAttribute('src') || '').trim()) out.ikonSeSrc++; });

            if (odkazy.length) {
                odkazy.forEach(a => {
                    const href = a.getAttribute('href') || '';
                    const cm = href.match(/[?&]id=(\d+)/);
                    const bm = href.match(/[?&]id_s=(\d+)/);
                    if (!cm || !bm) return;
                    const cid = parseInt(cm[1], 10);
                    zem(cid);
                    if (postaveno(a.querySelector('img'))) pridej(cid, parseInt(bm[1], 10));
                });
            } else {
                ikony.forEach(img => {
                    const m = (img.id || '').match(/^St(\d+)_(\d+)_o$/);
                    if (!m) return;
                    const cid = parseInt(m[1], 10);
                    zem(cid);
                    if (postaveno(img)) pridej(cid, parseInt(m[2], 10));
                });
            }
            out.slepa = !out.zeme.length;
            return out;
        },

        fetch: async function() {
            try {
                const doc = await window.DarkElfUtils.fetchPage(this.URL, this.TTL);
                return doc ? this.parse(doc) : null;
            } catch (e) {
                console.warn('DarkElfUtils.BuildingsAPI.fetch:', e.message);
                return null;
            }
        },

        zapomen: function() {
            try { sessionStorage.removeItem('de_fetch:' + this.URL); } catch (e) {  }
        },

        ma: function(data, idZeme, idS) {
            if (!data || data.slepa) return null;
            const s = data.stavby[parseInt(idZeme, 10)];
            if (!s) return null;
            return s.indexOf(idS) !== -1;
        }
    };

    function _parseHeroIds(doc, countryId) {
        if (!doc) return [];
        const cid = String(countryId);
        const ids = [];
        const sber = (root) => {
            root.querySelectorAll('a[href*="hero.asp?h="]').forEach(link => {
                const m = (link.getAttribute('href') || '').match(/hero\.asp\?h=(\d+)/i);
                if (m) {
                    const id = parseInt(m[1], 10);
                    if (!ids.includes(id)) ids.push(id);
                }
            });
        };

        if (/^[\w-]+$/.test(cid)) {
            doc.querySelectorAll('[id="h' + cid + '"]').forEach(sber);
        } else {
            const el = doc.getElementById('h' + cid);
            if (el) sber(el);
        }
        return ids;
    }

    let _mapDocPromise = null, _mapDocDen = null;
    function _fetchMapDoc() {
        const den = _herniDen();
        if (!_mapDocPromise || (den != null && den !== _mapDocDen)) {
            _mapDocDen = den;
            _mapDocPromise = window.DarkElfUtils.fetchPage('/map_new.asp');
        }
        return _mapDocPromise;
    }

    function _herniDen() {
        const h = window.DarkElfUtils.MapAPI.getHeader();
        const den = h ? parseInt(h.den, 10) : NaN;
        return isNaN(den) ? null : den;
    }

    function _denMapy(doc) {
        const el = doc.getElementById('info_text');
        const m = el && (el.textContent || '').match(/den\s+(\d+)/i);
        return m ? parseInt(m[1], 10) : null;
    }

    function _ctiPolohu(countryId) {
        const z = window.DarkElfUtils.Cache.get('heroIds', countryId);
        if (z === null || Array.isArray(z)) return z;
        const den = _herniDen();
        if (z.den != null && den != null && z.den !== den) return null;
        return Array.isArray(z.ids) ? z.ids : null;
    }
    function _ulozPolohu(countryId, ids) {
        window.DarkElfUtils.Cache.set('heroIds', countryId, { den: _herniDen(), ids: ids });
    }

    if (window.location.pathname.toLowerCase().includes('map_new.asp') ||
        window.name === 'mapa') {

        window.parent.addEventListener('message', function(event) {
            const msg = event.data;
            if (!msg || msg.type !== 'DE_HERO_REQUEST' || !msg.id) return;
            const heroIds = _parseHeroIds(document, msg.id);
            try {
                window.parent.postMessage(
                    { type: 'DE_HERO_RESPONSE', id: msg.id, heroIds, den: _denMapy(document) },
                    '*'
                );
            } catch(e) {}
        });
    }

    window.DarkElfUtils.HeroStaty = {
        PLATNOST_MS: 10 * 60 * 1000,
        _STRANKY: /(?:^|\/)(?:hero|artefacts_list)\.asp$/i,

        get: function(id) {
            return window.DarkElfUtils.Cache.get('heroStat', id);
        },
        set: function(id, h) {
            return window.DarkElfUtils.Cache.set('heroStat', id, h, Date.now() + this.PLATNOST_MS);
        },
        zahod: function(id) {
            if (id == null || id === '') return;
            window.DarkElfUtils.Cache.set('heroStat', id, null);
        },

        idZAdresy: function(cesta, dotaz) {
            if (!this._STRANKY.test(String(cesta || ''))) return null;
            const m = String(dotaz || '').match(/[?&]h=(\d+)/i);
            return m ? m[1] : null;
        },

        _priNacteni: function(okno) {
            const id = this.idZAdresy(okno.location.pathname, okno.location.search);
            if (id == null) return;
            const self = this;
            this.zahod(id);
            okno.addEventListener('pagehide', function() { self.zahod(id); });
        }
    };

    async function nactiHrdinu(id) {

        const zCache = window.DarkElfUtils.HeroStaty.get(id);

        if (zCache && zCache.verze === 2) return zCache;

        const doc = await window.DarkElfUtils.fetchPage('/hero.asp?h=' + id);
        if (!doc) return null;

        const h = { id: id, verze: 2, jmeno: null, majitel: null, majitelId: null, stav: null,
                    zeme: null, zemeId: null,
                    utok: 0, obrana: 0, pctUtok: 0, pctObrana: 0, pctMagObrana: 0, sk: 0,
                    precteno: false };

        const portret = doc.querySelector('a[href*="artefacts_list.asp?h="]');
        const jmenoTd = portret && portret.closest('td') && portret.closest('td').nextElementSibling;
        if (jmenoTd) {
            h.jmeno = jmenoTd.textContent.replace(/ /g, ' ').trim().split(/\s{2,}|\n/)[0].trim();
        }

        for (const td of doc.querySelectorAll('td')) {
            const popisek = td.textContent.replace(/ /g, ' ').trim().toLowerCase();
            const hodnota = td.nextElementSibling;
            if (!hodnota) continue;
            const radek = td.closest('tr');
            const cisla = radek ? (radek.textContent.match(/-?\d+/g) || []) : [];

            if (popisek.indexOf('ve služb') === 0 || popisek.indexOf('ve sluzb') === 0) {
                h.majitel = hodnota.textContent.replace(/ /g, ' ').trim();
                const odkaz = hodnota.querySelector('a[href*="mapa.asp?hrac="]');
                const m = odkaz && odkaz.getAttribute('href').match(/hrac=(\d+)/);
                if (m) h.majitelId = m[1];
            } else if (popisek === 'stav') {
                h.stav = hodnota.textContent.trim();
            } else if (popisek === 'země' || popisek === 'zeme') {

                h.zeme = hodnota.textContent.replace(/\u00a0/g, ' ').trim() || null;
                const odkaz = hodnota.querySelector('a[href*="mapa.asp?zeme="]');
                const m = odkaz && odkaz.getAttribute('href').match(/zeme=(\d+)/);
                if (m) h.zemeId = m[1];
            } else if (popisek.indexOf('mag. obrana') === 0) {
                if (cisla.length) h.pctMagObrana = parseInt(cisla[0], 10) || 0;
            } else if (popisek.indexOf('síla kouzla') === 0 || popisek.indexOf('sila kouzla') === 0) {
                if (cisla.length) h.sk = parseInt(cisla[0], 10) || 0;
            } else if (popisek.indexOf('tok a obrana') >= 0) {
                h.precteno = true;
                if (cisla.length >= 2) { h.utok = parseInt(cisla[0], 10) || 0; h.obrana = parseInt(cisla[1], 10) || 0; }
                else if (cisla.length === 1) { h.utok = parseInt(cisla[0], 10) || 0; }
            } else if (popisek.indexOf('level útok') === 0 || popisek.indexOf('level tok') === 0) {
                if (cisla.length) h.pctUtok = parseInt(cisla[0], 10) || 0;
            } else if (popisek.indexOf('level obrana') === 0) {
                if (cisla.length) h.pctObrana = parseInt(cisla[0], 10) || 0;
            }
        }

        if (!h.precteno) return null;

        window.DarkElfUtils.HeroStaty.set(id, h);
        return h;
    }

    function jeMuj(h, mojeId, mojeJmeno) {
        if (h.majitel === null) return true;
        if (h.majitelId && mojeId && String(h.majitelId) === String(mojeId)) return true;
        return !!(mojeJmeno && h.majitel === mojeJmeno);
    }

    window.DarkElfUtils.HeroAPI = {

        getStat: nactiHrdinu,

        jeMuj: jeMuj,

        getIds: function(countryId, forceRefresh) {
            if (!forceRefresh) {
                const cached = _ctiPolohu(countryId);
                if (cached !== null) return Promise.resolve(cached);
            }

            function _fallback(duvod, resolve) {
                return _fetchMapDoc().then(doc => {
                    if (!doc) {
                        console.warn('DarkElfUtils.HeroAPI.getIds: ' + duvod + ' a záložní' +
                                     ' stažení map_new.asp selhalo (země ' + countryId + ')' +
                                     ' – počítá se BEZ hrdinů.');
                        resolve([]);
                        return;
                    }
                    const ids = _parseHeroIds(doc, countryId);
                    _ulozPolohu(countryId, ids);
                    console.warn('DarkElfUtils.HeroAPI.getIds: ' + duvod +
                                 ' – hrdiny (' + ids.length + ') jsem vzal ze staženého' +
                                 ' map_new.asp (země ' + countryId + ').');
                    resolve(ids);
                });
            }

            if (window.parent === window) {
                return new Promise((resolve) => _fallback('stránka běží mimo herní rámy', resolve));
            }

            return new Promise((resolve) => {
                const timeout = setTimeout(() => {
                    window.parent.removeEventListener('message', handler);

                    _fallback('mapový rám neodpověděl do 3 s', resolve);
                }, 3000);

                function handler(event) {
                    const msg = event.data;
                    if (!msg || msg.type !== 'DE_HERO_RESPONSE') return;
                    if (String(msg.id) !== String(countryId)) return;
                    clearTimeout(timeout);
                    window.parent.removeEventListener('message', handler);

                    const den = _herniDen();
                    if (msg.den != null && den != null && msg.den < den) {
                        _fallback('mapový rám je ještě ze dne ' + msg.den, resolve);
                        return;
                    }
                    const ids = msg.heroIds || [];
                    _ulozPolohu(countryId, ids);
                    resolve(ids);
                }

                window.parent.addEventListener('message', handler);
                try {
                    window.parent.postMessage(
                        { type: 'DE_HERO_REQUEST', id: countryId },
                        '*'
                    );
                } catch(e) {
                    clearTimeout(timeout);
                    window.parent.removeEventListener('message', handler);
                    _fallback('postMessage selhal (' + e.message + ')', resolve);
                }
            });
        }
    };

    let currentLeague = window.DarkElfUtils.getLeague();
    if (currentLeague !== 'DEFAULT' && !window.location.pathname.includes('login') && !window.location.pathname.includes('ligy.asp')) {
        localStorage.setItem("de_last_known_league", currentLeague);
    }

    window.DarkElfUtils.MapArrows = (function () {
        const NS = 'http://www.w3.org/2000/svg';
        const ID_VRSTVY = 'de-bm-sipky';
        const BARVY = { 4: '#ffb020', 3: '#ff5555', 1: '#5bc0ff' };
        const BARVA_JINA = '#f2f2f2';
        const BARVY_DNU = ['#ffb020', '#ff7a3d', '#e8577a'];
        const OK = '#62d26f', CHYBI = '#ff5555';
        const POZICE_ODZNAKU = [0.3, 0.7, 0.5];
        const USEKU_TRASY = 16;
        const zdroje = {};
        let vrstva = null, skupina = null, nakreslene = [];

        const prvek = (tag, a) => {
            const el = document.createElementNS(NS, tag);
            for (const k in a) if (a[k] !== null && a[k] !== undefined) el.setAttribute(k, a[k]);
            return el;
        };
        const mapa = () => document.getElementById('maps');

        function stredZeme(id) {
            const m = mapa(), land = document.getElementById('x' + id);
            if (!m || !land) return null;
            const a = m.getBoundingClientRect(), r = land.getBoundingClientRect(), z = +m.style.zoom || 1;
            return {
                x: (r.left - a.left + r.width / 2) / z - m.clientLeft + m.scrollLeft,
                y: (r.top - a.top + r.height / 2) / z - m.clientTop + m.scrollTop,
            };
        }

        function trasa(z, kam, pruh) {
            const dx = kam.x - z.x, dy = kam.y - z.y, delka = Math.hypot(dx, dy);
            if (delka < 1) return null;
            const zaklad = Math.min(38, delka * 0.16);
            const prohnuti = zaklad + pruh * Math.max(zaklad, 24);
            const cx = (z.x + kam.x) / 2 - dy / delka * prohnuti;
            const cy = (z.y + kam.y) / 2 + dx / delka * prohnuti;
            const bod = (t) => ({
                x: (1 - t) * (1 - t) * z.x + 2 * t * (1 - t) * cx + t * t * kam.x,
                y: (1 - t) * (1 - t) * z.y + 2 * t * (1 - t) * cy + t * t * kam.y,
            });
            const tz = POZICE_ODZNAKU[pruh % POZICE_ODZNAKU.length], o = bod(tz);
            return { d: `M ${z.x} ${z.y} Q ${cx} ${cy} ${kam.x} ${kam.y}`, x: o.x, y: o.y, tz, bod };
        }

        function vzdalenostOdTrasy(t, x, y) {
            let nejmene = Infinity, a = t.bod(0);
            for (let i = 1; i <= USEKU_TRASY; i++) {
                const b = t.bod(i / USEKU_TRASY);
                const dx = b.x - a.x, dy = b.y - a.y, d2 = dx * dx + dy * dy;
                const k = d2 ? Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / d2)) : 0;
                nejmene = Math.min(nejmene, Math.hypot(x - a.x - k * dx, y - a.y - k * dy));
                a = b;
            }
            return nejmene;
        }

        function zajistiVrstvu(m) {
            if (!vrstva) {
                vrstva = prvek('svg', {});
                vrstva.id = ID_VRSTVY;

                vrstva.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;overflow:visible;'
                    + 'pointer-events:none;z-index:15';
                const defs = prvek('defs', {});
                const hrot = (id, barva, sirka, vyska) => {
                    const h = prvek('marker', { id, viewBox: '0 0 9 8', refX: '7.5', refY: '4', orient: 'auto',
                        markerUnits: 'userSpaceOnUse', markerWidth: sirka, markerHeight: vyska });
                    h.appendChild(prvek('path', { d: 'M0 0 L9 4 L0 8 L3 4 Z', fill: barva }));
                    defs.appendChild(h);
                };
                Object.keys(BARVY).map((typ) => [typ, BARVY[typ]]).concat([['jiny', BARVA_JINA]]).forEach(([typ, barva]) => {
                    hrot(`de-bm-hrot-${typ}-moje`, barva, 17, 15);
                    hrot(`de-bm-hrot-${typ}-spojenec`, barva, 11, 10);
                });
                BARVY_DNU.forEach((barva, d) => hrot(`de-ma-hrot-den${d}`, barva, 17, 15));
                vrstva.appendChild(defs);
                skupina = prvek('g', {});
                vrstva.appendChild(skupina);
            }
            if (vrstva.parentNode !== m) m.appendChild(vrstva);
        }

        const jeMoje = (s) => !!(s.plan || s.muj);
        const klicUtoku = (s) => [s.z, s.do, s.typ, s.hrac === undefined ? '' : s.hrac, s.muj ? 1 : 0].join(':');

        function slij() {
            const skutecne = [], plany = [], videne = new Set();
            Object.keys(zdroje).forEach((jmeno) => zdroje[jmeno].forEach((s) => {
                if (!s || s.z === null || s.z === undefined || s.do === null || s.do === undefined) return;
                if (s.plan) { plany.push(Object.assign({}, s, { druh: 'plan' })); return; }
                const k = klicUtoku(s);
                if (videne.has(k)) return;
                videne.add(k);
                skutecne.push(Object.assign({}, s, { druh: 'bezPlanu' }));
            }));
            const zbyle = [];
            plany.forEach((p) => {
                const u = skutecne.find((s) => s.muj && s.druh === 'bezPlanu'
                    && String(s.z) === String(p.z) && String(s.do) === String(p.do) && s.typ === p.typ);
                if (u) { u.druh = 'sPlanem'; u.planem = p; } else zbyle.push(p);
            });

            skutecne.sort((a, b) => Number(!!a.muj) - Number(!!b.muj) || (b.typ || 0) - (a.typ || 0));
            return skutecne.concat(zbyle);
        }

        function pruhy(seznam) {
            const obsazeno = new Map(), out = new Map();
            seznam.filter(jeMoje).concat(seznam.filter((s) => !jeMoje(s))).forEach((s) => {
                const k = s.z + '>' + s.do, p = obsazeno.get(k) || 0;
                obsazeno.set(k, p + 1);
                out.set(s, p);
            });
            return out;
        }

        function cara(s, t) {
            if (s.druh === 'plan') {
                const den = Math.max(0, Math.min(2, s.den || 0));
                const prisun = s.typ === 1;
                const barva = prisun ? BARVY[1] : BARVY_DNU[den];
                const g = prvek('g', { class: 'de-ma-plan', 'data-z': s.z, 'data-do': s.do, 'data-stitek': s.stitek });
                g.style.filter = 'drop-shadow(0 0 1px #000)';
                g.appendChild(prvek('path', {
                    class: 'de-ma-cara', 'data-typ': s.typ, d: t.d, fill: 'none', stroke: barva, 'stroke-linecap': 'round',
                    'stroke-width': prisun ? 2.2 : 3, 'stroke-dasharray': '9 6',
                    'marker-end': prisun ? 'url(#de-bm-hrot-1-moje)' : `url(#de-ma-hrot-den${den})`,
                }));
                return g;
            }
            const barva = BARVY[s.typ] || BARVA_JINA;
            const typ = BARVY[s.typ] ? s.typ : 'jiny';
            const g = prvek('g', {
                class: 'de-bm-sipka ' + (s.muj ? 'de-bm-sipka-moje' : 'de-bm-sipka-spojenec'),
                'data-z': s.z, 'data-do': s.do,
            });
            g.style.filter = 'drop-shadow(0 0 1px #000)';
            const p = prvek('path', {
                class: 'de-bm-cara', 'data-typ': s.typ, d: t.d, fill: 'none', stroke: barva, 'stroke-linecap': 'round',
                'stroke-width': s.muj ? 3.4 : 1.6,
                'marker-end': `url(#de-bm-hrot-${typ}-${s.muj ? 'moje' : 'spojenec'})`,
            });
            if (!s.muj) p.setAttribute('stroke-dasharray', '6 4');
            g.appendChild(p);
            return g;
        }

        function obsahOdznaku(s) {
            if (s.druh === 'plan') {
                if (s.sila === null || s.sila === undefined) return null;
                const okraj = s.typ === 1 ? BARVY[1] : (s.stav === 'chybi' ? CHYBI : OK);
                return { text: String(s.sila), okraj, moje: true, carky: '3 2', tlustsi: false, trida: 'de-ma-odznak' };
            }
            if (!s.odznak || s.sila === null || s.sila === undefined) return null;
            let text = String(s.sila), okraj = BARVY[s.typ] || BARVA_JINA, tlustsi = false;
            if (s.druh === 'sPlanem' && s.planem.potreba !== null && s.planem.potreba !== undefined) {
                const stacilo = s.sila >= s.planem.potreba;
                text += stacilo ? ' ✓' : ' ✗';
                okraj = stacilo ? OK : CHYBI;
                tlustsi = true;
            }
            return {
                text, okraj, moje: !!s.muj, carky: s.muj ? null : '3 2', tlustsi,
                trida: 'de-bm-odznak ' + (s.muj ? 'de-bm-odznak-moje' : 'de-bm-odznak-spojenec') + (s.druh === 'sPlanem' ? ' de-ma-splanem' : ''),
            };
        }

        function odznak(s, o, bod) {
            const g = prvek('g', { class: o.trida, 'data-z': s.z, 'data-do': s.do, 'data-typ': s.typ,
                'data-hrac': s.plan ? null : (s.hrac === null || s.hrac === undefined ? '' : s.hrac) });
            g.style.filter = 'drop-shadow(0 0 1px #000)';
            const [pismo, , , vyska] = o.moje ? [12.5, 8.5, 13, 18] : [10.5, 7, 9, 14];
            const ramecek = prvek('rect', {
                x: bod.x - o.sirka / 2, y: bod.y - vyska / 2, width: o.sirka, height: vyska, rx: o.moje ? 6 : 4,
                fill: '#170a05', stroke: o.okraj, 'stroke-width': o.tlustsi ? 2.4 : (o.moje ? 1.5 : 1.2),
            });
            if (o.carky) ramecek.setAttribute('stroke-dasharray', o.carky);
            g.appendChild(ramecek);
            const popis = prvek('text', {
                x: bod.x, y: bod.y + 0.5, fill: '#fff', 'font-family': 'Arial', 'font-size': pismo, 'font-weight': 'bold',
                'text-anchor': 'middle', 'dominant-baseline': 'central',
            });
            popis.textContent = o.text;
            g.appendChild(popis);
            return g;
        }

        function kresli() {
            const m = mapa();
            if (!m) return;
            const seznam = slij(), pruh = pruhy(seznam);
            const sipky = [], odznakySpojencu = [], odznaky = [], obsazeno = [];
            nakreslene = [];
            seznam.forEach((s) => {
                const a = stredZeme(s.z), b = stredZeme(s.do);
                const t = a && b ? trasa(a, b, pruh.get(s)) : null;
                if (!t) return;
                nakreslene.push({ s, t });
                sipky.push(cara(s, t));
            });

            const prekryva = (r) => obsazeno.some((q) => r.x < q.x + q.w + 2 && q.x < r.x + r.w + 2 && r.y < q.y + q.h + 2 && q.y < r.y + r.h + 2);
            const umisti = (o, t) => {
                let nej = null;
                for (const krok of [0, 0.08, -0.08, 0.16, -0.16, 0.24, -0.24, 0.32, -0.32]) {
                    const p = t.bod(Math.max(0.12, Math.min(0.88, t.tz + krok)));
                    const r = { x: p.x - o.sirka / 2, y: p.y - o.vyska / 2, w: o.sirka, h: o.vyska };
                    if (!nej) nej = { p, r };
                    if (!prekryva(r)) { nej = { p, r }; break; }
                }
                obsazeno.push(nej.r);
                return nej.p;
            };
            const sOdznakem = nakreslene.map((n) => ({ n, o: obsahOdznaku(n.s) })).filter((x) => x.o);
            sOdznakem.forEach(({ o }) => {
                const [, znak, okraj, vyska] = o.moje ? [12.5, 8.5, 13, 18] : [10.5, 7, 9, 14];
                o.sirka = o.text.length * znak + okraj;
                o.vyska = vyska;
            });
            sOdznakem.filter((x) => x.o.moje).concat(sOdznakem.filter((x) => !x.o.moje)).forEach(({ n, o }) => {
                (o.moje ? odznaky : odznakySpojencu).push(odznak(n.s, o, umisti(o, n.t)));
            });
            if (!sipky.length) {
                if (vrstva) vrstva.remove();
                return;
            }
            zajistiVrstvu(m);

            skupina.replaceChildren(...sipky, ...odznakySpojencu, ...odznaky);
        }

        return {

            set: function (jmeno, sipky) {
                zdroje[jmeno] = Array.isArray(sipky) ? sipky : [];
                kresli();
            },

            prekresli: kresli,

            vrstva: function () { return vrstva; },

            naBode: function (x, y, dosah, filtr) {
                let nej = null, d = dosah;
                nakreslene.forEach((n) => {
                    if (filtr && !filtr(n.s)) return;
                    const v = vzdalenostOdTrasy(n.t, x, y);
                    if (v <= d) { d = v; nej = n.s; }
                });
                return nej;
            },
            stredZeme: stredZeme,
            BARVY: BARVY,
            BARVY_DNU: BARVY_DNU,
        };
    })();

    document.addEventListener('click', function(e) {
        if (localStorage.getItem('de_picker_mode') === 'hero') {
            const link = e.target.closest('a');
            if (link && link.href && link.href.toLowerCase().includes('hero.asp?h=')) {
                e.preventDefault();
                e.stopPropagation();
                let m = link.href.match(/hero\.asp\?h=(\d+)/i);
                if (m) {
                    localStorage.removeItem('de_picker_mode');
                    let overlay = document.getElementById('de-picker-overlay');
                    if (overlay) overlay.remove();

                    const msg = { type: 'DE_HERO_PICKED', id: m[1] };
                    const broadcast = (win) => {
                        try { win.postMessage(msg, '*'); } catch(err){}
                        try {
                            for(let i=0; i<win.frames.length; i++) {
                                broadcast(win.frames[i]);
                            }
                        } catch(err){}
                    };
                    broadcast(window.top);
                }
            }
        }
    }, true);

    try { window.DarkElfUtils.HeroStaty._priNacteni(window); }
    catch (e) { console.warn('DarkElfUtils.HeroStaty:', e); }

    try { window.DarkElfUtils.Prihlaseni._priNacteni(); }
    catch (e) { console.warn('DarkElfUtils.Prihlaseni:', e); }

    console.log(`[DarkElfUtils v${window.DarkElfUtils.VERSION}] Inicializováno pro ligu: ${currentLeague}`);

})();

}

(function() {
    'use strict';

    if (!window.DarkElfUtils) {
        console.warn('[Noxtrip] DarkElfUtils není načteno.');
        return;
    }

    const MAP_CASTING_LS_LANDS = "DE_mapCasting_lands";

    function normalizeText(text) {
        if (!text) return "";
        return text.toString().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
    }

    function getStorageKeyWithLeague(leagueId) {
        return `${MAP_CASTING_LS_LANDS}_${leagueId}`;
    }

    function init() {
        if (!window.location.href.includes("magie.asp")) return;
        addSelectButton();
        addOdecitac();
        addPrehledML();
    }

    function addSelectButton() {
        const selectPlayer = document.getElementsByName("vladce")[0];
        if (!selectPlayer) return;

        const button = document.createElement('button');
        button.id = 'noxtrip_player_casting_VSK';
        button.className = "butt_sml";

        button.style.cssText = "margin: 8px auto 0 auto; cursor: pointer; display: block;";

        const img = document.createElement('img');
        img.src = "images/mapy/but_select.gif";
        img.style.maxWidth = "30px";

        button.appendChild(img);
        button.onclick = (e) => {
            e.preventDefault();
            handleSelection();
        };

        selectPlayer.parentNode.appendChild(button);
    }

    async function handleSelection() {
        const selectPlayer = document.getElementsByName("vladce")[0];
        const textAreaMagic = document.getElementById("textAreaMagic");

        let targetPlayer = null;
        let inputLands = [];

        if (selectPlayer && selectPlayer.selectedIndex > 0) {
            const selectedText = selectPlayer.options[selectPlayer.selectedIndex].text;
            const match = selectedText.match(/(.*?) \(/);
            if (match) targetPlayer = match[1].trim();
        }

        if (!targetPlayer && textAreaMagic && textAreaMagic.value.trim() !== "") {
            inputLands = textAreaMagic.value.split(',').map(l => l.trim()).filter(l => l !== "");
        }

        if (targetPlayer || inputLands.length > 0) {
            try {
                const result = await fetchAndParseMap(targetPlayer, inputLands);

                if (result.lands.length > 0) {
                    saveToStorageAndRefresh(result);

                    if (inputLands.length > 0) {
                        const foundNormalized = result.foundInputs;
                        const missing = inputLands.filter(l => !foundNormalized.includes(normalizeText(l)));

                        if (missing.length > 0) {
                            alert("✅ Hotovo: " + result.lands.length + " zemí přidáno.\n\n" +
                                  "❌ Nenalezeno: \n" +
                                  missing.join(", ") +
                                  "\n\nTip: Pokud vidíš dva názvy u sebe, zapomněl jsi mezi ně napsat čárku!");
                        }
                    }
                } else {
                    alert("❌ Chyba: Žádná ze zadaných zemí nebyla na mapě nalezena. Zkontroluj překlepy.");
                }
            } catch (error) {
                console.error("Chyba skriptu:", error);
            }
        } else {
            alert("Nejdřív vyber vládce nebo napiš názvy zemí.");
        }
    }

    async function fetchAndParseMap(player, landsList) {
        const html = await window.DarkElfUtils.fetchPage("/map_new.asp");
        return parseMapData(player, landsList, html);
    }

    function parseMapData(player, landsList, html) {
        const result = { lands: [], foundInputs: [] };

        if (!html) return result;
        const doc = (typeof html === 'string') ? new DOMParser().parseFromString(html, 'text/html') : html;

        const normalizedInputs = landsList.map(l => normalizeText(l));
        const mapDivs = doc.querySelectorAll("div[data-name]");

        mapDivs.forEach(div => {
            const dName = div.getAttribute("data-name");
            const dPlayer = div.getAttribute("data-player");
            const dId = div.getAttribute("data-id");
            const dNameNorm = normalizeText(dName);

            if (player) {
                if (dPlayer === player) {
                    result.lands.push([dId, dName]);
                }
            } else if (normalizedInputs.length > 0) {
                if (normalizedInputs.includes(dNameNorm)) {
                    result.lands.push([dId, dName]);
                    if (!result.foundInputs.includes(dNameNorm)) {
                        result.foundInputs.push(dNameNorm);
                    }
                }
            }
        });
        return result;
    }

    function saveToStorageAndRefresh(mapData) {

        const J = window.DarkElfUtils;
        let leagueId = J.getGameLeague ? J.getGameLeague() : J.getLeague();
        if (leagueId === 'DEFAULT') {
            try { leagueId = localStorage.getItem("de_last_known_league") || leagueId; } catch (e) {}
        }
        const storageKey = getStorageKeyWithLeague(leagueId);
        window.localStorage.setItem(storageKey, JSON.stringify({
            lands: mapData.lands,
            updatedAt: Date.now()
        }));

        for (let i = 0; i < window.parent.frames.length; i++) {
            const f = window.parent.frames[i];
            try {
                if (f.name === 'mapa' || f.location.pathname.includes("map_new.asp")) {
                    f.location.reload();
                }
            } catch (err) { }
        }
    }

    const ODEC_LS = "DE_odecitac";

    const ZEME_ODDELOVAC = /[,;|\/]|\s[-–—]\s/;

    const ZEME_SMETI = /^[\s,;|\/\-–—]+|[\s,;|\/\-–—]+$/g;

    const ZEME_MO_RE = /\(\s*(?:mo\s*)?(\d+)\s*(\+)?\s*\)/i;

    const HOTOVO_RE = /\(\s*(\d+)\s*hotovo\s*\)/i;

    const ZEME_POKROK_RE = /\(\s*(\d+)\s*ze?\s*(\d+)\s*\)/i;

    function klicPokroku(r, zeme) {
        return normalizeText(zeme) + "|" + (r.kouzlo ? r.kouzlo.nazev : "") + "|" + (r.nasobek || 1);
    }

    const ZEME_NASOBEK_RE = /^\s*(\d+)\s*(?:[×xX*](\++)?\s+|(\++)\s*[×xX*]\s*)/;

    function nasobkyZeme(text) {
        const out = {};
        String(text || "").split(/\r?\n/).forEach(line => {
            const c = line.indexOf(":");
            const telo = (c > -1) ? line.slice(c + 1) : line;
            telo.split(ZEME_ODDELOVAC).forEach(part => {
                const kus = String(part || "");
                const m = kus.match(ZEME_NASOBEK_RE);
                if (!m) return;
                const jmeno = kus.replace(ZEME_NASOBEK_RE, " ").replace(ZEME_MO_RE, " ")
                    .replace(ZEME_POKROK_RE, " ")
                    .replace(/\s+/g, " ").replace(ZEME_SMETI, "").trim();
                if (!jmeno) return;
                out[normalizeText(jmeno)] = { nasobek: parseInt(m[1], 10),
                                              plusy: (m[2] || m[3] || "").length };
            });
        });
        return out;
    }

    function parseLands(text) {
        const out = [];
        String(text || "").split(/\r?\n/).forEach(line => {
            const c = line.indexOf(":");
            const telo = (c > -1) ? line.slice(c + 1) : line;
            telo.split(ZEME_ODDELOVAC).forEach(part => {
                const name = String(part || "").replace(ZEME_NASOBEK_RE, " ")
                    .replace(ZEME_MO_RE, " ")
                    .replace(ZEME_POKROK_RE, " ")
                    .replace(/\s+/g, " ").replace(ZEME_SMETI, "").trim();
                if (name) out.push(name);
            });
        });
        return out;
    }

    function moZeZavorek(text) {
        const out = {};
        String(text || "").split(/\r?\n/).forEach(line => {
            const c = line.indexOf(":");
            const telo = (c > -1) ? line.slice(c + 1) : line;
            telo.split(ZEME_ODDELOVAC).forEach(part => {
                const kus = String(part || "");
                const m = kus.match(ZEME_MO_RE);
                if (!m) return;
                const jmeno = kus.replace(ZEME_NASOBEK_RE, " ")
                    .replace(ZEME_MO_RE, " ")
                    .replace(ZEME_POKROK_RE, " ")
                    .replace(/\s+/g, " ").replace(ZEME_SMETI, "").trim();
                if (jmeno) out[normalizeText(jmeno)] = "MO" + m[1] + (m[2] || "");
            });
        });
        return out;
    }

    function odecLigaKlic(jmeno) {
        let liga = window.DarkElfUtils.getLeague();
        if (liga === "DEFAULT") {
            try { liga = localStorage.getItem("de_last_known_league") || liga; } catch (e) {}
        }
        return ODEC_LS + "_" + jmeno + "_" + liga;
    }

    function dnesniDatum() {
        const d = new Date();
        return d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate();
    }

    function addOdecitac() {
        const ta = document.getElementById("textAreaMagic");
        if (!ta || document.getElementById("odec_box")) return;
        const cil = ta.parentNode;
        if (!cil) return;

        const box = document.createElement("div");
        box.id = "odec_box";

        box.style.cssText = "margin:6px 0 2px 0;font-family:Arial;font-size:11px;"
            + "max-width:100%;overflow-wrap:break-word;word-break:break-word;";
        cil.appendChild(box);
    }

    function kouzloSNasobkem(text) {
        const s = vytahniNasobek(text);
        let k = window.DarkElfUtils.Spells.byName(s.zbytek);
        if (k && !k.zbytekRaw) return { kouzlo: k, nasobek: s.nasobek, plusy: s.plusy };

        const holeCislo = String(text || "").match(/^\s*(\d+)(\+*)\s+(.+)$/);
        if (holeCislo) {
            k = window.DarkElfUtils.Spells.byName(holeCislo[3]);
            if (k && !k.zbytekRaw) {
                return { kouzlo: k, nasobek: parseInt(holeCislo[1], 10),
                         plusy: holeCislo[2].length };
            }
        }
        return null;
    }

    const MO_ZA_KOUZLEM = /^[\s\-–—]*\(?\s*(mo\s*-?\s*\d+(?:\s*-\s*\d+)?\s*\+?)\s*\??\s*\)?\s*/i;

    function kouzlaAPakZeme(line) {
        const tokeny = String(line || "").trim().split(/\s+/).filter(Boolean);
        if (!tokeny.length) return null;

        const kouzla = [];
        let i = 0;
        while (i < tokeny.length) {
            let sebrano = null;

            for (let delka = Math.min(4, tokeny.length - i); delka >= 1; delka--) {
                const k = kouzloSNasobkem(tokeny.slice(i, i + delka).join(" "));
                if (k) { sebrano = { k: k, dalsi: i + delka }; break; }
            }

            if (!sebrano) {
                for (let delka = 1; delka <= Math.min(4, tokeny.length - i); delka++) {
                    const v = rozpadVarianty(tokeny.slice(i, i + delka).join(" "));
                    if (!v) continue;
                    sebrano = { k: { kouzlo: v[0], nasobek: 1,
                                     varianty: v.map(x => x.nazev) }, dalsi: i + delka };
                    break;
                }
            }
            if (!sebrano) break;
            kouzla.push(sebrano.k);
            i = sebrano.dalsi;
        }
        if (!kouzla.length) return null;

        let zbytek = tokeny.slice(i).join(" ");
        const mo = zbytek.match(MO_ZA_KOUZLEM);
        if (mo) zbytek = zbytek.slice(mo[0].length);

        return { kouzla: kouzla, mo: mo ? vytahniMO(mo[1]) : "", zemeText: zbytek };
    }

    function zemeAPakKouzla(line, zemeIdx) {
        const casti = String(line || "").split(",").map(c => c.trim()).filter(Boolean);
        if (!casti.length) return null;

        if (kouzloSNasobkem(casti[0])) return null;

        const slova = casti[0].split(/\s+/);
        let zem = null, prvni = null;
        for (let i = 1; i < slova.length; i++) {
            const kandidat = kouzloSNasobkem(slova.slice(i).join(" "));
            if (!kandidat) continue;
            zem = slova.slice(0, i).join(" ");
            prvni = kandidat;
            break;
        }
        if (!zem || !prvni) return null;
        if (zemeIdx && !zemeIdx[normalizeText(zem)]) return null;

        const kouzla = [prvni];
        for (let i = 1; i < casti.length; i++) {
            const dalsi = kouzloSNasobkem(casti[i]);
            if (!dalsi) return null;
            kouzla.push(dalsi);
        }
        return { zeme: [zem], kouzla: kouzla };
    }

    const MO_V_TEXTU_RE = /(^|[\s_])mo\s*[-–—]?\s*\d/i;

    function vypadaJakoNovyRadek(line, zemeIdx) {
        const bezZavorek = String(line || "").replace(/\([^)]*\)/g, " ");
        if (MO_V_TEXTU_RE.test(bezZavorek)) return true;

        if (/\d\s*[-–]\s*\d/.test(String(line || ""))) return true;

        if (zemeIdx) {
            const prvni = String(line || "").split(ZEME_ODDELOVAC)[0]
                .replace(ZEME_NASOBEK_RE, " ").replace(/\([^)]*\)?/g, " ").trim();
            if (prvni && !zemeIdx[normalizeText(prvni)]
                && prvni.split(/[\s_()]+/).some(slovo => {
                    if (slovo.length < 2) return false;
                    const k = window.DarkElfUtils.Spells.byName(slovo);
                    return !!k && !k.zbytekRaw;
                })) {
                return true;
            }
        }

        const m = String(line || "").match(/^\s*([^-–—]+?)\s+[-–—]\s+/);
        if (!m || !zemeIdx) return false;
        const vlevo = m[1].trim();
        if (!vlevo || vlevo.indexOf(",") > -1) return false;
        return !zemeIdx[normalizeText(vlevo)];
    }

    const POZNAMKA_UVOZ_RE = /["„“”]([^"„“”]*)["„“”]/g;

    function vytahniUvozovky(text) {
        const poznamky = [];
        const bez = String(text || "").replace(POZNAMKA_UVOZ_RE, (m, t) => {
            if (t.trim()) poznamky.push(t.trim());
            return " ";
        }).replace(/\s+/g, " ").trim();
        return { text: bez, poznamka: poznamky.join(" ") };
    }

    function parseMLLine(line) {
        const c = line.indexOf(":");
        if (c === -1) return { stitek: "", telo: line.trim(), maDvojtecku: false };
        return { stitek: line.slice(0, c).trim(), telo: line.slice(c + 1).trim(), maDvojtecku: true };
    }

    function vytahniNasobek(stitek) {
        const t0 = String(stitek || "");

        const rozsah = rozsahNasobku(t0);
        if (rozsah) {
            const vnitrek = vytahniNasobek(rozsah.zbytek);
            if (vnitrek.nasobek === 1 && !vnitrek.plusy) {
                return { nasobek: rozsah.nasobek, plusy: rozsah.plusy, zbytek: vnitrek.zbytek };
            }
        }
        const t = t0;

        const pred = t.match(/^\s*(\d+)\s*[×xX*](\++)?\s*(.+)$/);
        if (pred) {
            return { nasobek: parseInt(pred[1], 10), plusy: (pred[2] || "").length,
                     zbytek: pred[3] };
        }

        const dvoj = t.match(/^\s*dvoj\s*(.+)$/i);
        if (dvoj && window.DarkElfUtils.Spells.byName(dvoj[1])) {
            return { nasobek: 2, plusy: 0, zbytek: dvoj[1] };
        }

        const za = t.match(/(\d+)\s*[×xX*](\++)?(?=$|[\s_])/);
        if (za) {
            const zbytek = (t.slice(0, za.index) + " " + t.slice(za.index + za[0].length))
                .replace(/\s+/g, " ").trim();
            return { nasobek: parseInt(za[1], 10), plusy: (za[2] || "").length,
                     zbytek: zbytek };
        }

        const hole = t.match(/^\s*(\d+)(\++)?\s+(.+)$/);
        if (hole && window.DarkElfUtils.Spells.byName(hole[3])) {
            return { nasobek: parseInt(hole[1], 10), plusy: (hole[2] || "").length,
                     zbytek: hole[3] };
        }
        return { nasobek: 1, plusy: 0, zbytek: t };
    }

    function rozsahNasobku(text) {
        const t = String(text || "");
        const m = t.match(/^\s*(\d)\s*[-–]\s*(\d)\s*[×xX*]?\s*(?=\S)/)
               || t.match(/\(\s*(\d)\s*[-–]\s*(\d)\s*\)/);
        if (!m) return null;
        const od = parseInt(m[1], 10), po = parseInt(m[2], 10);
        if (od < 1 || po <= od) return null;
        const zbytek = (t.slice(0, m.index) + " " + t.slice(m.index + m[0].length))
            .replace(/\s+/g, " ").trim();
        if (!zbytek) return null;
        return { nasobek: od, plusy: po - od, zbytek: zbytek };
    }

    function ozdobnyNadpis(line) {
        const t = String(line || "");
        const maOzdobu = /^[\s\-=*_#~]*[\-=*_#~]/.test(t) || /[\-=*_#~][\s\-=*_#~]*$/.test(t);
        if (!maOzdobu) return null;
        const holy = t.replace(/^[\s\-=*_#~]+/, "").replace(/[\s\-=*_#~]+$/, "").replace(/:$/, "").trim();
        if (!holy || holy.indexOf(",") > -1) return null;
        if (holy.split(/\s+/).length > 4) return null;
        return holy;
    }

    const VEZ_ZKRATKY = { osv: 5, mmv: 20, omv: 50 };
    const VEZ_ZKRATKY_RE = /(^|[\s_])(osv|mmv|omv)(?=$|[\s_])/i;

    const PRIZNAK_NEU_RE = /(^|[\s_])neu(?=$|[\s_])/i;

    function maNeu(stitek) {
        return PRIZNAK_NEU_RE.test(String(stitek || ""));
    }

    const PRIZNAK_ENT_RE = /(^|[\s_])ent(?=$|[\s_])/i;

    function maEnt(stitek) {
        return PRIZNAK_ENT_RE.test(String(stitek || ""));
    }

    const PRIZNAK_MO_ZEMI_RE = /(^|[\s_(])mo(?!\s*[-–—]?\s*\d)(?=$|[\s_)])/i;

    const PRIZNAK_SKMAX_RE = /(^|[\s_])(sk\s*(?:max|top|nejvy[šs]{1,2}[íi]?)|(?:max|top|nejvy[šs]{1,2}[íi]?)\s*sk)(?=$|[\s_])/i;

    function maSKmax(stitek) {
        return PRIZNAK_SKMAX_RE.test(String(stitek || ""));
    }

    const PRIZNAK_SKMIN_RE = /(^|[\s_])sk\s*(\d+)(?:\s*-\s*\d+)?\s*\+?(?=$|[\s_])/i;

    function skMinZeStitku(stitek) {
        const m = String(stitek || "").match(PRIZNAK_SKMIN_RE);
        return m ? parseInt(m[2], 10) : 0;
    }

    const SKMAX_TOLERANCE = 0.8;

    function nejsilnejsiClen(cast) {
        let nej = null;
        ((cast && cast.clenove) || []).forEach(c => {
            if (!nej || (c.silaMax || 0) > (nej.silaMax || 0)) nej = c;
        });
        return (nej && nej.silaMax) ? nej : null;
    }

    function zpusobilySKmax(silaMax, cast) {
        const nej = nejsilnejsiClen(cast);
        if (!nej) return false;
        return (silaMax || 0) >= Math.ceil(nej.silaMax * SKMAX_TOLERANCE);
    }

    function prahSKmaxSily(cast) {
        const nej = nejsilnejsiClen(cast);
        if (!nej) return 0;
        const min = nej.silaMin || Math.round(nej.silaMax / 3);
        return Math.round((min + nej.silaMax) / 2);
    }

    const SLOVO_NEUTRALKA_RE = /(^|[\s_])neutr[a-záčďéěíňóřšťúůýž]*(?=$|[\s_])/i;

    function vytahniMO(text) {
        const zk = String(text || "").match(VEZ_ZKRATKY_RE);
        if (zk) return "MO" + VEZ_ZKRATKY[zk[2].toLowerCase()];

        const m = String(text || "").match(/mo\s*-?\s*(\d+)(?:\s*-\s*(\d+))?(\s*\+)?/i);
        if (!m) return "";
        const cislo = (x) => String(parseInt(x, 10));
        let out = "MO" + cislo(m[1]);
        if (m[2] != null) out += "-" + cislo(m[2]);
        if (m[3]) out += "+";
        return out;
    }

    function maPrioritu(stitek) {
        return /!/.test(String(stitek || ""));
    }

    function klicSlouceni(r) {
        return [r.kat || "", r.kouzlo.nazev, r.mo, r.poznamka || "",
                r.poznamkaNejista || "",
                r.nasobek, r.prio ? "!" : "", r.neu ? "neu" : "",
                r.ent ? "ent" : "",
                r.skmax ? "skmax" : "", r.skMin || "",
                variantyRadku(r).join("/"), r.plusy || 0,
                r.hotovo || 0].join("|");
    }

    function slucRadky(radky) {
        const poradi = [];
        const podleKlice = {};
        radky.forEach(r => {
            const klic = klicSlouceni(r);
            if (!podleKlice[klic]) {

                podleKlice[klic] = kopieRadku(r, { zeme: [], videno: [], poznamky: [], moZeme: {} });
                poradi.push(klic);
            }
            const cil = podleKlice[klic];
            if (r.poznamka && cil.poznamky.indexOf(r.poznamka) === -1) cil.poznamky.push(r.poznamka);

            Object.keys(r.moZeme || {}).forEach(k => {
                const nova = r.moZeme[k], stara = cil.moZeme[k];
                if (!stara) { cil.moZeme[k] = nova; return; }
                const a = moRozsah(stara), b = moRozsah(nova);
                cil.moZeme[k] = (b && (!a || b.min > a.min)) ? nova : stara;
            });
            r.zeme.forEach(z => {
                const n = normalizeText(z);
                if (cil.videno.indexOf(n) === -1) { cil.videno.push(n); cil.zeme.push(z); }
            });
        });

        const out = poradi.map(k => podleKlice[k]);
        return out.filter(r => r.prio).concat(out.filter(r => !r.prio));
    }

    function hlavickaML(line) {
        const m = String(line || "").match(/^\s*ML\s*(\d{1,2})\s*\.\s*(\d{1,2})\s*\.?\s*$/i);
        return m ? { den: parseInt(m[1], 10), mesic: parseInt(m[2], 10), text: line.trim() } : null;
    }

    const HRAC_RADEK_RE = /^(.+?)\s+-\s+(\d+)\s+-\s+\/([^\/]*)\/\s*-\s*(.*)$/;

    const HRAC_DOPISEK_ODDELOVAC = /\s*·\s*/;

    function jeNasDopisek(cast) {
        const t = String(cast || "").trim();

        if (/^chybí(\s|$)/i.test(t)) return true;

        if (!/\sby\s+\S/i.test(t)) return false;
        const m = t.match(/^([^(]+?)(?:\s+MO\d|\s*\(|\s+by\s)/i);
        if (!m) return false;

        const kusy = m[1].split(",").map(x => x.trim()).filter(Boolean);
        return kusy.length > 0
            && kusy.every(x => !!window.DarkElfUtils.Spells.byName(x));
    }

    function hracskyRadek(line) {
        const m = String(line || "").match(HRAC_RADEK_RE);
        if (!m) return null;

        if (m[1].indexOf(":") > -1) return null;
        const casti = String(m[4] || "").split(HRAC_DOPISEK_ODDELOVAC)
                          .map(x => x.trim()).filter(Boolean);
        return { jmeno: m[1].trim(), pocet: parseInt(m[2], 10),
                 mimo: parseLands(m[3]),
                 poznamka: casti.filter(x => !jeNasDopisek(x)).join(" · "),
                 dopisky: casti.filter(jeNasDopisek) };
    }

    function zapisHrace(h, dopisky) {
        const mimo = (h.mimo || []).length ? ("/" + h.mimo.join(",") + "/") : "//";
        const nas = dopisky
            ? (dopisky[normalizeText(h.jmeno)] || "")
            : (h.dopisky || []).join(" · ");
        const pozn = [h.poznamka, nas].filter(Boolean).join(" · ");
        return [h.jmeno, h.pocet, mimo, pozn].join(" - ").replace(/\s+$/, "");
    }

    function alianceVMape(zeme) {
        const podleId = Object.create(null);
        (zeme || []).forEach(z => {
            if (!z || !z.id_aliance || !z.aliance) return;
            const id = String(z.id_aliance);
            const a = podleId[id]
                || (podleId[id] = { id: id, nazev: String(z.aliance), zemi: 0, hraci: Object.create(null) });
            a.zemi++;
            if (z.hrac) a.hraci[z.hrac] = true;
        });
        return Object.keys(podleId).map(id => podleId[id])
            .map(a => ({ id: a.id, nazev: a.nazev, zemi: a.zemi, hracu: Object.keys(a.hraci).length }))
            .sort((a, b) => (b.zemi - a.zemi) || a.nazev.localeCompare(b.nazev, "cs"));
    }

    function soupiskaAliance(zeme, idAliance) {
        const id = String(idAliance), pocty = Object.create(null);
        (zeme || []).forEach(z => {
            if (!z || !z.hrac || String(z.id_aliance) !== id) return;
            pocty[z.hrac] = (pocty[z.hrac] || 0) + 1;
        });
        return Object.keys(pocty).map(j => ({ jmeno: j, pocet: pocty[j] }))
            .sort((a, b) => (b.pocet - a.pocet) || a.jmeno.localeCompare(b.jmeno, "cs"));
    }

    function doplnSoupisku(data, soupiska) {
        const vysledek = { pridano: 0, opraveno: 0, nejde: [] };
        if (!data) return vysledek;
        data.hraci = data.hraci || [];
        const znami = Object.create(null);
        data.hraci.forEach(h => { znami[normalizeText(h.jmeno)] = h; });
        (soupiska || []).forEach(s => {
            const klic = normalizeText(s.jmeno);
            const h = znami[klic];
            if (h) {
                if (h.pocet !== s.pocet) { h.pocet = s.pocet; vysledek.opraveno++; }
                return;
            }
            const novy = { jmeno: s.jmeno, pocet: s.pocet, mimo: [], poznamka: "", dopisky: [] };
            const zpet = hracskyRadek(zapisHrace(novy));
            if (!zpet || normalizeText(zpet.jmeno) !== klic) { vysledek.nejde.push(s.jmeno); return; }
            data.hraci.push(novy);
            znami[klic] = novy;
            vysledek.pridano++;
        });
        return vysledek;
    }

    function odeberPrazdneHrace(data, jmena) {
        if (!data || !data.hraci) return 0;
        const pred = data.hraci.length, jen = jmena ? jmena.map(normalizeText) : null;
        data.hraci = data.hraci.filter(h =>
            (jen && jen.indexOf(normalizeText(h.jmeno)) === -1) || (h.mimo || []).length || h.poznamka || (h.dopisky || []).length);
        return pred - data.hraci.length;
    }

    function hlavickaDnes() {
        const d = new Date();
        return "ML " + d.getDate() + "." + (d.getMonth() + 1) + ".";
    }

    const KAT_TOP = "Top prio";
    const KAT_ZAKOUZLENO = "Zakouzleno";
    const KAT_VYCHOZI = "Prio 1";

    const KAT_JISTOTA = "Pro jistotu překouzlit s max SK";
    const KAT_PEVNE = [KAT_TOP, "Prio 1", "Prio 2", "Prio 3", KAT_JISTOTA];

    function katZeSekce(nazev) {
        const n = normalizeText(nazev || "");
        if (!n) return null;

        if (/(^|[\s_\-])zakouzl/.test(n)) return KAT_ZAKOUZLENO;
        if (/(^|[\s_\-])jistot/.test(n)) return KAT_JISTOTA;
        if (n.indexOf("top prio") > -1) return KAT_TOP;

        if (n.indexOf("pozadavk") > -1) return KAT_VYCHOZI;

        const m = n.match(/^prio\s*(\d+)/);
        if (m) {
            const c = parseInt(m[1], 10);
            if (c < 1) return KAT_TOP;
            return "Prio " + Math.min(c, 3);
        }
        return String(nazev).trim();
    }

    function jeHracskaSekce(sekceNazev) {
        const kat = katZeSekce(sekceNazev);
        return !!kat && kat !== KAT_ZAKOUZLENO && KAT_PEVNE.indexOf(kat) === -1;
    }

    function holyNadpis(line) {
        const t = String(line || "").replace(/:\s*$/, "").trim();
        if (!t || t.indexOf(",") > -1) return null;
        return jeHracskaSekce(t) ? null : t;
    }

    function posudJmeno(text, znamiHraci) {
        if (!znamiHraci || !znamiHraci.length) return { typ: "nevim", kandidati: [] };
        const t = normalizeText(text);
        if (!t) return { typ: "nevim", kandidati: [] };

        const presne = znamiHraci.filter(h => normalizeText(h) === t);
        if (presne.length) return { typ: "hrac", kandidati: presne };

        const zacina = znamiHraci.filter(h => normalizeText(h).indexOf(t) === 0);
        return { typ: "nejiste", kandidati: zacina };
    }

    function majitelZemi(zeme, zemeIdx) {
        if (!zemeIdx || !zeme || !zeme.length) return null;
        const maj = [];
        for (let i = 0; i < zeme.length; i++) {
            const z = zemeIdx[normalizeText(zeme[i])];
            if (!z || !z.hrac) continue;
            if (maj.indexOf(z.hrac) === -1) maj.push(z.hrac);
            if (maj.length > 1) return null;
        }
        return maj.length === 1 ? maj[0] : null;
    }

    function posudNaJmeno(text, ctx, majitel, ptatSe) {
        const klic = normalizeText(text);
        const drive = ctx && ctx.rozhodnuti && ctx.rozhodnuti[klic];
        if (drive) return (drive.typ === "poznamka") ? {} : { hrac: drive.jmeno || text };

        const zeptejSe = (kandidati) => {
            if (!ptatSe || !ctx || !ctx.nejista) return false;
            if (!ctx.nejista.some(x => x.klic === klic)) {
                ctx.nejista.push({ klic: klic, text: text, kandidati: kandidati });
            }
            return true;
        };

        const hraci = (ctx && ctx.hraci) || [];

        if (!hraci.length) return { nejiste: zeptejSe([]) };

        const soud = posudJmeno(text, hraci);
        if (soud.typ === "hrac") return { hrac: text };

        if (majitel && normalizeText(majitel).indexOf(klic) === 0) return { hrac: text };

        const kandidati = [];
        if (majitel) kandidati.push(majitel);
        soud.kandidati.forEach(k => { if (kandidati.indexOf(k) === -1) kandidati.push(k); });

        return { nejiste: zeptejSe(kandidati) };
    }

    function rozdelHraceAPoznamku(zbytek, uvnitrHracskeSekce, ctx, majitel, ptatSe) {
        const t = String(zbytek || "").trim();
        if (!t) return { hrac: "", poznamka: "" };
        if (uvnitrHracskeSekce) return { hrac: "", poznamka: t };

        let jmenoText = t, poznText = "";
        const m = t.match(/^([^=(]+?)\s*[=(]\s*(.+?)\)?$/);
        if (m) { jmenoText = m[1].trim(); poznText = m[2].trim(); }

        const soud = posudNaJmeno(jmenoText, ctx, majitel, ptatSe);
        if (soud.hrac) return { hrac: soud.hrac, poznamka: poznText };

        return { hrac: "", poznamka: t, nejiste: !!soud.nejiste };
    }

    const KAT_NA_VYBER = [KAT_TOP, "Prio 1", "Prio 2", "Prio 3", KAT_JISTOTA, KAT_ZAKOUZLENO];

    function kategorieSekce(nazev, ctx) {
        const klic = normalizeText(nazev);
        if (!klic) return null;
        const drive = ctx && ctx.rozhodnuti && ctx.rozhodnuti[klic];
        if (drive && drive.typ === "kategorie") return drive.kat || null;
        if (drive) return null;

        if (!jeHracskaSekce(nazev)) return null;
        const hraci = (ctx && ctx.hraci) || [];
        if (!hraci.length) return null;
        if (posudJmeno(nazev, hraci).typ === "hrac") return null;

        if (ctx.nejistaSekce && !ctx.nejistaSekce.some(x => x.klic === klic)) {
            ctx.nejistaSekce.push({ klic: klic, text: String(nazev).trim() });
        }
        return null;
    }

    function katRadku(sekceNazev, prio, hrac) {
        const zeSekce = katZeSekce(sekceNazev);
        if (zeSekce === KAT_ZAKOUZLENO) return KAT_ZAKOUZLENO;
        if (prio) return KAT_TOP;

        if (jeHracskaSekce(sekceNazev)) return KAT_VYCHOZI;
        if (hrac) return KAT_VYCHOZI;
        return zeSekce || KAT_VYCHOZI;
    }

    function stariSnimkuMs(hlavicka) {
        const raw = hlavicka && hlavicka.cache_date;
        const t = window.DarkElfUtils.parseHerniCas(raw);
        if (!Number.isFinite(t)) return null;
        return Math.max(0, Date.now() - t);
    }

    function stariText(ms) {
        if (ms == null) return "";
        const min = Math.floor(ms / 60000);
        return min < 1 ? "před chvílí" : ("před " + min + " min");
    }

    const SNIMEK_STARY_MS = 3 * 60 * 1000;

    function denZMapy(ctx) {
        if (ctx && ctx.den != null) return ctx.den;
        try {
            const h = window.DarkElfUtils.MapAPI.getHeader();
            const d = h && h.den != null ? parseInt(h.den, 10) : NaN;
            return isNaN(d) ? null : d;
        } catch (e) { return null; }
    }

    function popisDuvoduNeu(duvod) {
        if (duvod === "bez-dne") return "nemám herní den — nenačetla se mapa?";
        if (duvod === "spehnora-nesedi") return "špehnora nesedí na žádné složení — divná data";
        return "neobsazená země po odloglém hráči — model na ni neplatí";
    }

    function moznostiNeu(jmeno, z, den) {
        const N = window.DarkElfUtils && window.DarkElfUtils.NeutralAPI;
        if (!N || !z) return null;
        const duvod = N.duvod(z, den);
        if (duvod === "ok" || duvod === "neni-neutralka") return null;
        if (duvod === "bez-dne") return jmeno + " — " + popisDuvoduNeu(duvod);
        const mozne = N.moznosti(z, den).map(m => m.mo);
        const unik = mozne.filter((m, i) => mozne.indexOf(m) === i);
        return jmeno + " — odloglá zem"
            + (unik.length ? (", možné MO: " + unik.join(", ")) : ", složení se nedá rozložit");
    }

    function doplnNeutralky(sekce, ctx) {
        const N = window.DarkElfUtils && window.DarkElfUtils.NeutralAPI;
        if (!N || !ctx || !ctx.zemeIdx) return;
        const den = denZMapy(ctx);

        function zarad(r, jmeno) {
            if ((r.moZeme || {})[normalizeText(jmeno)]) return "";
            const z = ctx.zemeIdx[normalizeText(jmeno)];
            if (!z || !N.jeNeutralka(z)) return "";
            const v = N.mo(z, den);
            if (!v) return "neu";
            return v.mo > 0 ? ("MO" + v.mo) : "";
        }

        sekce.forEach(sek => {
            const nove = [];
            sek.radky.forEach(r => {

                if (r.mo || r.neu || r.skmax || r.skMin || r.kat === KAT_ZAKOUZLENO
                    || !r.zeme.length) { nove.push(r); return; }

                const skupiny = {}, poradi = [];
                r.zeme.forEach(jmeno => {
                    const klic = zarad(r, jmeno);
                    if (!skupiny[klic]) { skupiny[klic] = []; poradi.push(klic); }
                    skupiny[klic].push(jmeno);
                });
                if (poradi.length === 1 && poradi[0] === "") { nove.push(r); return; }

                poradi.forEach(klic => {
                    const zeme = skupiny[klic];
                    const moZeme = {};
                    zeme.forEach(jm => {
                        const k = normalizeText(jm);
                        if ((r.moZeme || {})[k]) moZeme[k] = r.moZeme[k];
                    });
                    nove.push(Object.assign({}, r, {
                        zeme: zeme, moZeme: moZeme,
                        mo: (klic === "" || klic === "neu") ? "" : klic,
                        neu: (klic === "neu")
                    }));
                });
            });
            sek.radky = nove;
        });
    }

    function rozdelPodleNasobku(sekce) {
        sekce.forEach(sek => {
            const nove = [];
            sek.radky.forEach(r => {
                const podle = r.nasobekZeme || {};
                delete r.nasobekZeme;
                const klice = Object.keys(podle);
                if (!klice.length || !r.zeme.length) { nove.push(r); return; }

                const skupiny = {}, poradi = [];
                r.zeme.forEach(jmeno => {

                    const v = podle[normalizeText(jmeno)]
                        || { nasobek: r.nasobek || 1, plusy: r.plusy || 0 };
                    const klic = v.nasobek + "+" + v.plusy;
                    if (!skupiny[klic]) { skupiny[klic] = { v: v, zeme: [] }; poradi.push(klic); }
                    skupiny[klic].zeme.push(jmeno);
                });

                poradi.forEach(klic => {
                    const sk = skupiny[klic];
                    const moZeme = {};
                    sk.zeme.forEach(jm => {
                        const k = normalizeText(jm);
                        if ((r.moZeme || {})[k]) moZeme[k] = r.moZeme[k];
                    });
                    nove.push(Object.assign({}, r, {
                        zeme: sk.zeme, moZeme: moZeme,
                        nasobek: sk.v.nasobek, plusy: sk.v.plusy
                    }));
                });
            });
            sek.radky = nove;
        });
    }

    function parseML(text, ctx) {
        ctx = ctx || {};
        ctx.nejista = [];
        ctx.nejistaSekce = [];
        ctx.nejistyNasobek = [];
        const sekce = [];
        let aktualni = { nazev: "", radky: [] };
        sekce.push(aktualni);
        const nezarazeno = [];

        const nezarazenoKat = [];
        const odloz = (line) => { nezarazeno.push(line); nezarazenoKat.push(katRadku(aktualni.nazev, maPrioritu(line), "")); };
        const hraci = [];

        let posledni = null;
        let hlavicka = null;

        let kouzloHlavicka = null;

        String(text || "").split(/\r?\n/).forEach(raw => {
            const line = raw.trim();
            if (!line) { posledni = null; kouzloHlavicka = null; return; }

            if (line.charAt(0) === "≈") return;

            if (!hlavicka) {
                const h = hlavickaML(line);
                if (h) { hlavicka = h; return; }
            } else if (hlavickaML(line)) {

                posledni = null;
                kouzloHlavicka = null;
                return;
            }

            const hr = hracskyRadek(line);
            if (hr) {
                hraci.push(hr);
                posledni = null;
                kouzloHlavicka = null;
                return;
            }

            const { telo, maDvojtecku } = parseMLLine(line);

            const surovyStitek = parseMLLine(line).stitek;

            const hotovoM = surovyStitek.match(HOTOVO_RE);
            const hotovoRadku = hotovoM ? parseInt(hotovoM[1], 10) : 0;
            const uvoz = vytahniUvozovky(surovyStitek);
            const stitek = uvoz.text.replace(ZEME_POKROK_RE, " ")
                .replace(HOTOVO_RE, " ")
                .replace(/\s+/g, " ").trim();
            const { nasobek, plusy, zbytek } = vytahniNasobek(stitek);

            const proHledani = zbytek.replace(/!/g, " ").replace(/\s+/g, " ").trim();
            const kouzlo = stitek ? window.DarkElfUtils.Spells.byName(proHledani) : null;

            const spojena = stitek ? rozpadSpojeni(zbytek) : null;
            if (spojena) {
                const moStitu = vytahniMO(stitek);
                const prioStitu = maPrioritu(stitek);

                const neuStitu = maNeu(stitek);
                const entStitu = maEnt(stitek);
                const skmaxStitu = maSKmax(stitek);
                const skMinStitu = skMinZeStitku(stitek);

                const kouzlaSpoje = spojena.map(k => k.nazev);
                const klicN = klicNasobku(kouzlaSpoje, nasobek);
                const volba = (nasobek > 1 && ctx.rozhodnuti) ? ctx.rozhodnuti[klicN] : null;
                if (nasobek > 1 && !(volba && volba.typ === "nasobek")) {
                    const drive = ctx.nejistyNasobek
                        && ctx.nejistyNasobek.filter(x => x.klic === klicN)[0];
                    if (drive) {

                        if (drive.radky.indexOf(line) === -1) drive.radky.push(line);
                    } else if (ctx.nejistyNasobek) {
                        ctx.nejistyNasobek.push({ klic: klicN, text: stitek, radky: [line],
                                                  kouzla: kouzlaSpoje, nasobek: nasobek });
                    }
                    odloz(line);
                    posledni = null;
                    return;
                }

                const maNasobek = (nazev) => !volba
                    || (volba.kouzla || []).indexOf(nazev) > -1;
                spojena.forEach(k => {
                    aktualni.radky.push({
                        kouzlo: k, stitekRaw: stitek,
                        nasobek: maNasobek(k.nazev) ? nasobek : 1, prio: prioStitu,
                        plusy: plusy, hotovo: hotovoRadku,
                        mo: moStitu, neu: neuStitu, ent: entStitu,
                        skmax: skmaxStitu, skMin: skMinStitu,
                        poznamka: uvoz.poznamka,
                        zeme: parseLands(telo), moZeme: moZeZavorek(telo),

                        nasobekZeme: nasobkyZeme(telo)
                    });
                    const r = aktualni.radky[aktualni.radky.length - 1];
                    r.kat = katRadku(aktualni.nazev, r.prio, "");
                });

                posledni = null;
                return;
            }

            if (stitek && nepoznaneSpojeni(zbytek)) {
                odloz(line);
                posledni = null;
                kouzloHlavicka = null;
                return;
            }

            const varianty = stitek ? rozpadVarianty(zbytek) : null;
            if (varianty) {
                aktualni.radky.push({
                    kouzlo: varianty[0], varianty: varianty.map(x => x.nazev),
                    stitekRaw: stitek, nasobek: nasobek, prio: maPrioritu(stitek),
                    mo: vytahniMO(stitek), ent: maEnt(stitek), poznamka: uvoz.poznamka,
                    zeme: parseLands(telo), moZeme: moZeZavorek(telo),
                    nasobekZeme: nasobkyZeme(telo)
                });
                posledni = aktualni.radky[aktualni.radky.length - 1];
                posledni.kat = katRadku(aktualni.nazev, posledni.prio, "");
                return;
            }

            if (kouzlo) {
                aktualni.radky.push({
                    kouzlo: kouzlo,
                    stitekRaw: stitek,
                    nasobek: nasobek,
                    plusy: plusy,
                    hotovo: hotovoRadku,
                    prio: maPrioritu(stitek),
                    mo: vytahniMO(kouzlo.zbytek) || vytahniMO(stitek),
                    neu: maNeu(stitek),
                    ent: maEnt(stitek),
                    skmax: maSKmax(stitek),
                    skMin: skMinZeStitku(stitek),

                    poznamka: (kouzlo.zbytekRaw || kouzlo.zbytek)
                                           .replace(SLOVO_NEUTRALKA_RE, " ")
                                           .replace(PRIZNAK_NEU_RE, " ")
                                           .replace(PRIZNAK_ENT_RE, " ")
                                           .replace(PRIZNAK_MO_ZEMI_RE, " ")
                                           .replace(PRIZNAK_SKMAX_RE, " ")
                                           .replace(PRIZNAK_SKMIN_RE, " ")
                                           .replace(VEZ_ZKRATKY_RE, " ")
                                           .replace(/mo\s*-?\s*\d+(?:\s*-\s*\d+)?\s*\+?/i, "")
                                           .replace(/[\[\]()!]/g, "")
                                           .replace(/^[\s_-]+|[\s_-]+$/g, "")
                                           .replace(/\s+/g, " ").trim(),
                    zeme: parseLands(telo),
                    moZeme: moZeZavorek(telo),
                    nasobekZeme: nasobkyZeme(telo)
                });
                posledni = aktualni.radky[aktualni.radky.length - 1];

                const majitel = majitelZemi(posledni.zeme, ctx.zemeIdx);

                const vZakouzleno = katZeSekce(aktualni.nazev) === KAT_ZAKOUZLENO;
                const rozdel = rozdelHraceAPoznamku(posledni.poznamka, jeHracskaSekce(aktualni.nazev),
                                                    ctx, majitel, !vZakouzleno);
                posledni.kat = katRadku(aktualni.nazev, posledni.prio, rozdel.hrac);

                if (posledni.kat === KAT_ZAKOUZLENO) {

                    const kdo = rozdel.hrac
                        ? (rozdel.poznamka ? (rozdel.hrac + "= " + rozdel.poznamka) : rozdel.hrac)
                        : rozdel.poznamka;
                    posledni.poznamka = [kdo, uvoz.poznamka ? ('"' + uvoz.poznamka + '"') : ""]
                        .filter(Boolean).join(" ");
                    return;
                }

                posledni.poznamkaNejista = rozdel.nejiste ? rozdel.poznamka : "";
                posledni.poznamka = [rozdel.nejiste ? "" : rozdel.poznamka, uvoz.poznamka]
                    .filter(Boolean).join(" ");
                return;
            }

            const nadpis = ozdobnyNadpis(line) || (maDvojtecku ? null : holyNadpis(line));
            if (nadpis || (maDvojtecku && !telo)) {
                const jmenoSekce = nadpis || stitek;

                aktualni = { nazev: kategorieSekce(jmenoSekce, ctx) || jmenoSekce, radky: [] };
                sekce.push(aktualni);
                posledni = null;
                kouzloHlavicka = null;
                return;
            }

            if (!maDvojtecku) {
                const uvozR = vytahniUvozovky(line);
                const rozpad = kouzlaAPakZeme(uvozR.text);
                if (rozpad && rozpad.zemeText.trim()) {
                    rozpad.kouzla.forEach(k => {
                        aktualni.radky.push({
                            kouzlo: k.kouzlo,
                            varianty: k.varianty || null,
                            stitekRaw: line,
                            nasobek: k.nasobek,
                            plusy: k.plusy || 0,
                            prio: maPrioritu(line),
                            mo: rozpad.mo,
                            poznamka: uvozR.poznamka,
                            zeme: parseLands(rozpad.zemeText),
                            moZeme: moZeZavorek(rozpad.zemeText),
                            nasobekZeme: nasobkyZeme(rozpad.zemeText)
                        });
                        const r = aktualni.radky[aktualni.radky.length - 1];
                        r.kat = katRadku(aktualni.nazev, r.prio, "");
                    });

                    posledni = (rozpad.kouzla.length === 1)
                        ? aktualni.radky[aktualni.radky.length - 1] : null;
                    return;
                }
                if (rozpad && rozpad.kouzla.length === 1 && !rozpad.zemeText.trim()) {
                    kouzloHlavicka = { kouzlo: rozpad.kouzla[0].kouzlo,
                                       nasobek: rozpad.kouzla[0].nasobek,
                                       prio: maPrioritu(line) };
                    posledni = null;
                    return;
                }
            }

            if (!maDvojtecku) {
                const obraceny = zemeAPakKouzla(line, ctx.zemeIdx);
                if (obraceny) {
                    obraceny.kouzla.forEach(k => {
                        aktualni.radky.push({
                            kouzlo: k.kouzlo,
                            stitekRaw: line,
                            nasobek: k.nasobek,
                            prio: maPrioritu(line),
                            mo: "",
                            poznamka: "",
                            zeme: obraceny.zeme.slice(),
                            moZeme: {}
                        });
                        const r = aktualni.radky[aktualni.radky.length - 1];
                        r.kat = katRadku(aktualni.nazev, r.prio, "");
                    });

                    posledni = null;
                    return;
                }
            }

            const podHlavickou = kouzloHlavicka && !maDvojtecku && line.match(MO_ZA_KOUZLEM);
            if (podHlavickou) {
                const zbytekRadku = line.slice(podHlavickou[0].length);
                aktualni.radky.push({
                    kouzlo: kouzloHlavicka.kouzlo,
                    stitekRaw: line,
                    nasobek: kouzloHlavicka.nasobek,
                    prio: kouzloHlavicka.prio,
                    mo: vytahniMO(podHlavickou[1]),
                    poznamka: "",
                    zeme: parseLands(zbytekRadku),
                    moZeme: moZeZavorek(zbytekRadku)
                });
                posledni = aktualni.radky[aktualni.radky.length - 1];
                posledni.kat = katRadku(aktualni.nazev, posledni.prio, "");
                return;
            }

            if (!maDvojtecku && posledni && vypadaJakoNovyRadek(line, ctx.zemeIdx)) {
                odloz(line);
                posledni = null;
                kouzloHlavicka = null;
                return;
            }

            if (!maDvojtecku && posledni) {
                parseLands(line).forEach(z => posledni.zeme.push(z));

                const dalsiMO = moZeZavorek(line);
                Object.keys(dalsiMO).forEach(k => { posledni.moZeme[k] = dalsiMO[k]; });

                const dalsiNasobky = nasobkyZeme(line);
                if (Object.keys(dalsiNasobky).length) {
                    posledni.nasobekZeme = Object.assign(posledni.nasobekZeme || {}, dalsiNasobky);
                }
                return;
            }

            odloz(line);
            posledni = null;
        });

        if (ctx.zemeIdx) {
            sekce.forEach(sek => sek.radky.forEach(r => {
                r.zeme = r.zeme.map(z => {
                    const nalez = ctx.zemeIdx[normalizeText(z)];
                    return (nalez && nalez.zeme) ? nalez.zeme : z;
                });
            }));
        }

        rozdelPodleNasobku(sekce);

        doplnNeutralky(sekce, ctx);

        sekce.forEach(sek => { sek.radky = slucRadky(sek.radky); });
        return { hlavicka: hlavicka, nejista: ctx.nejista,
                 nejistaSekce: ctx.nejistaSekce, nejistyNasobek: ctx.nejistyNasobek,
                 hraci: hraci,
                 sekce: sekce.filter(s => s.radky.length || s.nazev), nezarazeno: nezarazeno, nezarazenoKat: nezarazenoKat };
    }

    function cenaRadku(r, slevaPct) {
        const kusu = r.zeme.length * r.nasobek;
        const plna = kusu * r.kouzlo.cena;
        const sleva = window.DarkElfUtils.Spells.maSlevu(r.kouzlo.nazev) ? (slevaPct || 0) : 0;
        return { kusu: kusu, max: plna, min: Math.round(plna * (100 - sleva) / 100) };
    }

    function cz(n) { return (n || 0).toLocaleString("cs-CZ"); }

    const OKO_SRC = "/images/s/o.gif";

    function odkazNaMapu(idZeme, doc) {
        const a = (doc || document).createElement("a");
        a.href = "mapa.asp?zeme=" + idZeme;
        a.target = "mapa";
        a.title = "Ukázat zem na mapě";
        a.style.cssText = "margin-right:4px;text-decoration:none;";
        const img = (doc || document).createElement("img");
        img.src = OKO_SRC;
        img.alt = "oko";
        img.style.cssText = "vertical-align:middle;";
        a.appendChild(img);
        return a;
    }

    function skAttrSafe(t) {
        return String(t == null ? "" : t)
            .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    }

    function kouzloRadku(r) {
        if (!r) return null;
        if (r.kouzla && r.kouzla.length) return r.kouzla[0];
        return r.kouzlo || null;
    }

    function skupinaKouzla(r) {
        const k = kouzloRadku(r);
        return window.DarkElfUtils.Spells.kategorie(k ? k.nazev : "");
    }

    function klicMO(r) {
        const rozsah = moRozsah(r && r.mo);
        return rozsah ? rozsah.min : 0;
    }

    function seradVKategorii(radky) {
        return radky.slice().sort((a, b) => {
            const ka = skupinaKouzla(a), kb = skupinaKouzla(b);
            return (ka.skupina - kb.skupina) || (ka.poradi - kb.poradi) || (klicMO(a) - klicMO(b));
        });
    }

    function poradiProVystup(data, nutne) {
        const podleKat = {};
        const hraci = [];
        (nutne || []).forEach(kat => { podleKat[kat] = []; });

        data.sekce.forEach(sek => {
            sek.radky.forEach(r => {
                const kat = r.kat || katRadku(sek.nazev, r.prio, "");
                if (!podleKat[kat]) {
                    podleKat[kat] = [];
                    if (KAT_PEVNE.indexOf(kat) === -1 && kat !== KAT_ZAKOUZLENO) hraci.push(kat);
                }
                podleKat[kat].push(r);
            });
        });

        const out = [];
        KAT_PEVNE.concat(hraci).concat([KAT_ZAKOUZLENO]).forEach(kat => {
            if (podleKat[kat] && (podleKat[kat].length || (nutne || []).indexOf(kat) > -1)) {

                out.push({ nazev: kat, radky: seradVKategorii(slucRadky(podleKat[kat])) });
            }
        });
        return out;
    }

    function poznamkaCena(souhrn) {
        if (!souhrn) return null;
        const d = new Date();
        const dvoj = (n) => (n < 10 ? "0" + n : String(n));
        const cas = d.getDate() + "." + (d.getMonth() + 1) + ". " + d.getHours() + ":" + dvoj(d.getMinutes());
        return "≈ orientační cena " + souhrn + " · " + cas;
    }

    const KOSE_MO = [20, 30, 40, 50, 100, 150, 200, 300, 400, 500, 1000];

    const PRAH_SESKUPENI = 3;

    function kosProMO(min) {

        if (!(min >= KOSE_MO[0])) return null;
        let kos = null;
        KOSE_MO.forEach(k => { if (min >= k) kos = k; });
        return kos;
    }

    const RODINA_STITY = ["Vojenský štít velký", "Vojenský štít", "Pás zmatení", "Magický štít velký", "Magický štít"];
    const RODINA_KLETBY = ["Dvojitá kletba", "Kletba", "Nespokojenost", "Krupobití", "Magický vír"];

    function rodinaKouzla(nazev) {
        if (RODINA_STITY.indexOf(nazev) > -1) return "stity";
        if (RODINA_KLETBY.indexOf(nazev) > -1) return "kletby";
        return null;
    }

    function poradiVRodine(nazev) {
        const r = rodinaKouzla(nazev);
        if (r === "stity") return RODINA_STITY.indexOf(nazev);
        if (r === "kletby") return RODINA_KLETBY.indexOf(nazev);
        return 0;
    }

    function rozpadSpojeni(stitek) {
        const t = String(stitek || "");
        if (t.indexOf("+") < 0) return null;

        const bezMO = t.replace(/mo\s*-?\s*\d+(?:\s*-\s*\d+)?\s*\+?/i, " ")
            .replace(PRIZNAK_SKMAX_RE, " ")
            .replace(PRIZNAK_SKMIN_RE, " ")
            .replace(PRIZNAK_NEU_RE, " ")
            .replace(PRIZNAK_ENT_RE, " ")
            .replace(PRIZNAK_MO_ZEMI_RE, " ")
            .replace(SLOVO_NEUTRALKA_RE, " ")
            .replace(VEZ_ZKRATKY_RE, " ")
            .replace(/[!]/g, " ");

        const casti = bezMO.split("+")
            .map(c => c.replace(/^[\s_-]+|[\s_-]+$/g, ""))
            .filter(Boolean);
        if (casti.length < 2) return null;

        const kouzla = [];
        for (let i = 0; i < casti.length; i++) {
            const k = window.DarkElfUtils.Spells.byName(casti[i]);
            if (!k || k.zbytekRaw) return null;
            if (kouzla.some(x => x.nazev === k.nazev)) return null;
            kouzla.push(k);
        }
        return kouzla;
    }

    function nepoznaneSpojeni(stitek) {
        const S = window.DarkElfUtils.Spells;
        const t = String(stitek || "").replace(/mo\s*-?\s*\d+(?:\s*-\s*\d+)?\s*\+?/ig, " ");
        const m = t.match(/\p{L}\s*\+\s*(\p{L}+)/u);
        if (!m) return false;
        const slovo = S.norm(m[1]);
        if (slovo.length < 3) return false;
        return Object.keys(S.LIST).concat(Object.keys(S.ALIAS))
            .some(x => S.norm(x).indexOf(slovo) === 0);
    }

    function rozpadVarianty(stitek) {
        const t = String(stitek || "");
        if (t.indexOf("/") < 0) return null;
        const bezMO = t.replace(/mo\s*-?\s*\d+(?:\s*-\s*\d+)?\s*\+?/i, " ").replace(/[!]/g, " ");
        const casti = bezMO.split("/")
            .map(c => c.replace(/^[\s_-]+|[\s_-]+$/g, ""))
            .filter(Boolean);
        if (casti.length < 2) return null;

        const kouzla = [];
        for (let i = 0; i < casti.length; i++) {
            const k = window.DarkElfUtils.Spells.byName(casti[i]);
            if (!k || k.zbytekRaw) return null;
            if (kouzla.some(x => x.nazev === k.nazev)) return null;
            kouzla.push(k);
        }
        return kouzla;
    }

    function variantyRadku(r) {
        return (r && r.varianty && r.varianty.length) ? r.varianty : [r.kouzlo.nazev];
    }

    function spojRodiny(radky) {

        const spojitelny = (r) => !!rodinaKouzla(r.kouzlo.nazev) && r.nasobek === 1
            && !(r.varianty && r.varianty.length);

        const klicem = (r) => [rodinaKouzla(r.kouzlo.nazev), r.mo || "",
                               r.prio ? "!" : "", r.skmax ? "skmax" : "", r.skMin || "",
                               r.plusy || 0, r.hotovo || 0, r.neu ? "neu" : "",
                               r.ent ? "ent" : "",
                               r.poznamka || "", r.poznamkaNejista || "",
                               r.zeme.join("")].join("|");

        const skupiny = {};
        radky.forEach(r => {
            if (!spojitelny(r)) return;
            const klic = klicem(r);
            if (!skupiny[klic]) skupiny[klic] = [];
            skupiny[klic].push(r);
        });

        const hotovo = {}, vysledek = [];
        radky.forEach(r => {
            if (!spojitelny(r)) { vysledek.push(r); return; }
            const klic = klicem(r);
            if (hotovo[klic]) return;
            hotovo[klic] = true;
            const skupina = skupiny[klic].slice().sort(
                (a, b) => poradiVRodine(a.kouzlo.nazev) - poradiVRodine(b.kouzlo.nazev));

            vysledek.push(Object.assign({}, skupina[0],
                { kouzla: skupina.map(x => x.kouzlo) }));
        });

        return vysledek;
    }

    function rozpadKose(radky) {
        const out = [];
        radky.forEach(r => {
            const rozsah = moRozsah(r.mo);
            const jeKos = !!rozsah && rozsah.max !== rozsah.min && rozsah.min >= KOSE_MO[0];
            if (!jeKos || r.zeme.length < 2) { out.push(r); return; }

            const podleMO = {}, zbytek = [];
            r.zeme.forEach(z => {
                const vlastni = (r.moZeme || {})[normalizeText(z)];
                if (!vlastni) { zbytek.push(z); return; }
                (podleMO[vlastni] = podleMO[vlastni] || []).push(z);
            });
            if (!Object.keys(podleMO).length) { out.push(r); return; }

            const kopie = (mo, zeme) => {
                const moZeme = {};
                zeme.forEach(z => { moZeme[normalizeText(z)] = mo; });
                return kopieRadku(r, { mo: mo, zeme: zeme, moZeme: moZeme });
            };
            Object.keys(podleMO).forEach(mo => out.push(kopie(mo, podleMO[mo])));
            if (zbytek.length) out.push(kopie(r.mo, zbytek));
        });
        return out;
    }

    function slucDoRadku(radky, mo) {
        const prvni = radky[0];
        const zeme = [], moZeme = {};
        radky.forEach(r => {
            r.zeme.forEach(z => {
                const k = normalizeText(z);
                if (zeme.indexOf(z) === -1) zeme.push(z);

                moZeme[k] = (r.moZeme && r.moZeme[k]) || r.mo || "MO0";
            });
        });
        return kopieRadku(prvni, { mo: mo, zeme: zeme, moZeme: moZeme });
    }

    function seskupPoKosich(vstup) {
        const radky = rozpadKose(vstup);
        const skupiny = {}, poradi = [];
        radky.forEach(r => {
            const rozsah = moRozsah(r.mo);
            const min = rozsah ? rozsah.min : 0;

            const kos = kosProMO(min);
            if (kos == null) { poradi.push(r); return; }

            const klic = [r.kouzlo.nazev, r.poznamka || "", r.poznamkaNejista || "",
                          r.nasobek, r.prio ? "!" : "", r.ent ? "ent" : "",
                          r.skmax ? "skmax" : "", r.skMin || "",
                          variantyRadku(r).join("/"), r.plusy || 0, r.hotovo || 0,
                          kos].join("|");
            if (!skupiny[klic]) { skupiny[klic] = { kos: kos, radky: [] }; poradi.push(klic); }
            skupiny[klic].radky.push(r);
        });

        const out = [];
        poradi.forEach(klic => {
            if (typeof klic !== "string") { out.push(klic); return; }
            const sk = skupiny[klic];

            const seslani = sk.radky.reduce((n, r) => n + r.zeme.length, 0);
            if (seslani < PRAH_SESKUPENI) { sk.radky.forEach(r => out.push(r)); return; }

            if (sk.radky.length < 2) { sk.radky.forEach(r => out.push(r)); return; }

            const jePresna = (r) => { const q = moRozsah(r.mo); return !!q && isFinite(q.max); };

            const zemiHodnoty = {};
            sk.radky.forEach(r => {
                if (jePresna(r)) zemiHodnoty[r.mo] = (zemiHodnoty[r.mo] || 0) + r.zeme.length;
            });

            const skupinky = [], kdeHodnota = {}, zbytek = [];
            sk.radky.forEach(r => {
                if (jePresna(r) && (zemiHodnoty[r.mo] || 0) >= PRAH_SESKUPENI) {
                    if (kdeHodnota[r.mo] == null) {
                        kdeHodnota[r.mo] = skupinky.length;
                        skupinky.push({ mo: r.mo, radky: [] });
                    }
                    skupinky[kdeHodnota[r.mo]].radky.push(r);
                } else zbytek.push(r);
            });
            if (zbytek.length) skupinky.push({ mo: null, radky: zbytek });

            skupinky.forEach(sub => {
                const radky = sub.radky;

                if (sub.mo) { out.push(slucDoRadku(radky, sub.mo)); return; }

                const zbyloSeslani = radky.reduce((n, r) => n + r.zeme.length, 0);
                if (radky.length < 2 || zbyloSeslani < PRAH_SESKUPENI) {
                    radky.forEach(r => out.push(r));
                    return;
                }

                out.push(slucDoRadku(radky, "MO" + sk.kos + "+"));
            });
        });

        return seradVKategorii(out);
    }

    function kouzlaDoRoletky() {
        const S = window.DarkElfUtils.Spells;
        const polozky = Object.keys(S.LIST).map(nazev => {
            const k = S.kategorie(nazev);
            return { nazev: nazev, skupina: k.skupina, poradi: k.poradi, kat: k.nazev };
        });
        polozky.sort((a, b) => (a.skupina - b.skupina) || (a.poradi - b.poradi));

        const out = [];
        polozky.forEach(x => {
            if (!out.length || out[out.length - 1].kat !== x.kat) {
                out.push({ kat: x.kat, kouzla: [] });
            }
            out[out.length - 1].kouzla.push(x.nazev);
        });
        return out;
    }

    function rozpadPodleMO(radky) {
        const out = [];
        (radky || []).forEach(r => {
            const skupiny = {}, poradi = [];
            r.zeme.forEach(z => {
                const mo = (r.moZeme && r.moZeme[normalizeText(z)]) || r.mo || "";
                if (!skupiny[mo]) { skupiny[mo] = []; poradi.push(mo); }
                skupiny[mo].push(z);
            });
            if (poradi.length <= 1) { out.push(r); return; }

            poradi.sort((a, b) => (moRozsah(a) || { min: 0 }).min - (moRozsah(b) || { min: 0 }).min);
            poradi.forEach(mo => {
                const moZeme = {};
                skupiny[mo].forEach(z => { moZeme[normalizeText(z)] = mo; });
                out.push(kopieRadku(r, { mo: mo, zeme: skupiny[mo], moZeme: moZeme }));
            });
        });

        const vysledek = [], kde = {};
        out.forEach(r => {
            const k = klicSlouceni(r);
            if (kde[k] === undefined) { kde[k] = vysledek.length; vysledek.push(r); return; }
            const cil = vysledek[kde[k]];
            const zeme = cil.zeme.slice(), videno = zeme.map(normalizeText);
            r.zeme.forEach(z => {
                if (videno.indexOf(normalizeText(z)) === -1) { videno.push(normalizeText(z)); zeme.push(z); }
            });
            const poznamky = (cil.poznamky || []).slice();
            (r.poznamky || []).forEach(p => { if (poznamky.indexOf(p) === -1) poznamky.push(p); });
            vysledek[kde[k]] = kopieRadku(cil, {
                zeme: zeme, poznamky: poznamky,
                moZeme: Object.assign({}, r.moZeme || {}, cil.moZeme || {}) });
        });
        return vysledek;
    }

    function exportML(data, cenaSouhrn, dnes, pokrok, dopisky) {
        const den = dnes || new Date();
        const hlavicka = "ML " + den.getDate() + "." + (den.getMonth() + 1) + ".";
        const radky = slozML(data, cenaSouhrn, pokrok, dopisky).split("\n");

        if (hlavickaML(radky[0])) {
            radky[0] = hlavicka;
            return radky.join("\n");
        }

        return hlavicka + "\n\n" + radky.join("\n");
    }

    function rozdelPodlePokroku(r, pokrok) {
        if (!pokrok || !(r.nasobek > 1) || !r.zeme.length) return [{ radek: r, hotovo: 0 }];
        const skupiny = {}, poradi = [];
        r.zeme.forEach(z => {
            const h = pokrok[klicPokroku(r, z)] || 0;
            if (!skupiny[h]) { skupiny[h] = []; poradi.push(h); }
            skupiny[h].push(z);
        });
        if (poradi.length === 1 && poradi[0] === 0) return [{ radek: r, hotovo: 0 }];

        poradi.sort((a, b) => a - b);
        return poradi.map(h => ({
            radek: Object.assign({}, r, { zeme: skupiny[h] }),
            hotovo: h
        }));
    }

    function slozML(data, cenaSouhrn, pokrok, dopisky) {
        const radky = [];
        if (data.hlavicka) radky.push(data.hlavicka.text);

        if ((data.hraci || []).length) {
            if (radky.length) radky.push("");
            data.hraci.forEach(h => radky.push(zapisHrace(h, dopisky)));
        }
        let prvniSekce = true;

        const nezarazeno = data.nezarazeno || [], nezKat = data.nezarazenoKat || [];
        const nutne = nezKat.filter((k, i) => nezKat.indexOf(k) === i);
        poradiProVystup(data, nutne).forEach(sek => {
            if (sek.nazev) {
                if (radky.length) radky.push("");
                radky.push(sek.nazev + ":");
            } else if (!prvniSekce) {

                radky.push("");
            }
            prvniSekce = false;
            nezarazeno.forEach((line, i) => { if (nezKat[i] === sek.nazev) radky.push(line); });

            let minulaKat = null;
            spojRodiny(seskupPoKosich(sek.radky)).forEach(puvodni => {
                const kat = skupinaKouzla(puvodni).skupina;
                if (minulaKat !== null && kat !== minulaKat) radky.push("");
                minulaKat = kat;
                rozdelPodlePokroku(puvodni, pokrok).forEach(({ radek: r, hotovo }) => {

                let stitek = (r.varianty && r.varianty.length)
                    ? r.varianty.map(n => window.DarkElfUtils.Spells.zkratka(n)).join("/")
                    : (r.kouzla || [r.kouzlo])
                        .map(k => window.DarkElfUtils.Spells.zkratka(k.nazev)).join("+");
                if (r.mo) stitek += "_" + r.mo;

                else if (r.neu) stitek += "_neu";

                if (r.ent && r.mo) stitek += "_ent";

                if (r.skmax) stitek += "_SKmax";
                if (r.skMin) stitek += "_SK" + r.skMin + "+";
                if (r.poznamkaNejista) stitek += "_" + r.poznamkaNejista;

                if (r.poznamka) {
                    stitek += (r.kat === KAT_ZAKOUZLENO)
                        ? ("_" + r.poznamka) : (' "' + r.poznamka + '"');
                }

                if (hotovo) stitek += " (" + hotovo + " ze "
                        + ((r.hotovo || 0) + (r.nasobek || 1)) + ")";

                if (r.nasobek > 1 || r.plusy) {
                    stitek = (r.nasobek || 1) + "×" + "+".repeat(r.plusy || 0) + stitek;
                }

                if (r.hotovo) stitek += " (" + r.hotovo + " hotovo)";
                if (r.prio) stitek = "! " + stitek;

                const vypis = r.zeme.map(z => {
                    const mo = (r.moZeme || {})[normalizeText(z)];

                    if (!mo || mo === r.mo) return z;
                    return z + " (" + mo.replace(/^MO/, "") + ")";
                });
                radky.push(stitek + ":" + (vypis.length ? " " + vypis.join(",") : ""));
                });
            });
        });
        const pozn = poznamkaCena(cenaSouhrn);
        if (pozn) { radky.push(""); radky.push(pozn); }
        return radky.join("\n");
    }

    function indexZemi(zeme) {
        const idx = {};
        (zeme || []).forEach(z => { if (z && z.zeme) idx[normalizeText(z.zeme)] = z; });
        return idx;
    }

    function pozadavekZeme(r, jmeno) {
        const zavorka = (r && r.moZeme) ? r.moZeme[normalizeText(jmeno)] : null;
        return moRozsah(zavorka || (r ? r.mo : ""));
    }

    function moRozsah(mo) {
        const m = String(mo || "").match(/^MO(\d+)(?:-(\d+))?(\+)?$/);
        if (!m) return null;
        const min = parseInt(m[1], 10);
        const max = (m[2] != null) ? parseInt(m[2], 10) : (m[3] ? Infinity : min);
        return { min: min, max: max };
    }

    const ODHAD_PROCENTNI = 50;
    const ODHAD_CHRAM = 200;

    const MO_HRDINU = { pct: {} };

    function moZPrivate(z) {
        const p = z && z.private;

        if (!p || p.domu == null || p.doma_war3 == null) return null;
        const magu = parseInt(p.doma_war3, 10) || 0;
        const domu = parseInt(p.domu, 10) || 0;
        const vez = window.DarkElfUtils.parseTower(z.img_vez);
        const zaklad = (magu > 0 && domu > 0) ? (3 * magu * magu / domu) : 0;
        const hrdina = (zaklad > 0 && MO_HRDINU.pct[parseInt(z.id, 10)]) || 0;
        const nasobek = (vez ? (vez.magMul || 1) : 1) + hrdina / 100;
        const mo = Math.floor(zaklad * nasobek + (vez ? (vez.magAdd || 0) : 0));
        return { jistota: "presna", mo: mo, vez: vez, zdroj: "private", magu: magu, hrdina: hrdina };
    }

    function moZeme(z, den) {

        const presna = moZPrivate(z);
        if (presna) return presna;

        const N = window.DarkElfUtils.NeutralAPI;
        if (N && N.jeNeutralka(z)) {
            const denZ = (den === undefined) ? denZMapy(null) : den;
            const v = N.mo(z, denZ);

            if (!v) return { jistota: "nezname", mo: null, vez: null,
                             zdroj: "neutralka", neutralka: true,
                             duvod: N.duvod(z, denZ) };
            return { jistota: "presna", mo: v.mo, vez: v.vez, zdroj: "neutralka",
                     neutralka: true, magu: v.magu, domku: v.domku };
        }

        const vez = window.DarkElfUtils.parseTower(z.img_vez);
        const bezVojska = !z.land_power;
        const procentni = !!vez && vez.magMul > 1;

        if (procentni) {

            if (bezVojska) return { jistota: "presna", mo: 0, vez: vez };
            return { jistota: "odhad", vez: vez,
                     mo: (vez.key === "temple") ? ODHAD_CHRAM : ODHAD_PROCENTNI };
        }
        const pevna = vez ? vez.magAdd : 0;
        return bezVojska
            ? { jistota: "presna", mo: pevna, vez: vez }
            : { jistota: "spodni", mo: pevna, vez: vez };
    }

    const HAJ_STAV = { stavby: null };

    function jeMojeZem(z) {
        const s = HAJ_STAV.stavby;
        if (s && !s.slepa && s.stavby && s.stavby[parseInt(z.id, 10)]) return true;
        try {
            const h = window.DarkElfUtils.MapAPI.getHeader();
            if (h && h.id_hrace != null && z.id_hrac != null) return String(h.id_hrace) === String(z.id_hrac);
        } catch (e) {  }
        return false;
    }

    function hajZeme(z, typ, r, jmeno) {
        const nic = { mo: 0, zdroj: "", popis: "" };
        if (typ !== "cervene" || !z) return nic;

        if (jeMojeZem(z)) return { mo: 0, zdroj: "moje", popis: "" };

        if (parseInt(z.id_rasa, 10) !== 10) return nic;

        const napsana = r && jmeno && (((r.moZeme || {})[normalizeText(jmeno)]) || r.mo);
        if (z.private && napsana) {
            return { mo: 0, zdroj: "spojenec", popis: "háj nepočítám — MO napsal spojenec" };
        }
        return { mo: 10, zdroj: "predpoklad", popis: "magický háj +10 (entí zem)" };
    }

    function stojiHaj(z) {
        const B = window.DarkElfUtils && window.DarkElfUtils.BuildingsAPI;
        return !!(B && HAJ_STAV.stavby && z) && B.ma(HAJ_STAV.stavby, z.id, B.HAJ) === true;
    }

    function hajeKZbourani(data, cast, idx, idxId) {
        const S = window.DarkElfUtils.Spells, out = {}, HAJ = 10;
        const cervene = nazev => (S.LIST[nazev] || {}).typ === "cervene";
        const pridej = z => out[z.id] || (out[z.id] = { zeme: z.zeme, id: z.id, slabe: [] });
        ((data && data.sekce) || []).forEach(sek => sek.radky.forEach(r => {
            if (!r.kouzlo || !variantyRadku(r).some(cervene)) return;
            r.zeme.forEach(j => { const z = idx[normalizeText(j)]; if (z && stojiHaj(z)) pridej(z); });
        }));
        ((cast && cast.kouzla) || []).forEach(k => {
            const z = idxId ? idxId[k.zemeId] : null;
            if (!z || k.typ !== "cervene" || !stojiHaj(z)) return;
            const zaznam = pridej(z), mo = moZeme(z).mo || 0;
            if (k.sila > mo && k.sila <= mo + HAJ) zaznam.slabe.push(k.sila);
        });
        return Object.keys(out).map(id => out[id]);
    }

    function escapeRe(t) {
        return String(t == null ? "" : t).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    }

    function najdiVText(text, hledane) {
        const out = [];
        const casti = String(hledane || "").trim().split(/\s+/).map(escapeRe).filter(Boolean);
        if (!casti.length) return out;
        const radky = String(text || "").split("\n");
        let pozice = 0;
        radky.forEach((radek, i) => {
            const re = new RegExp(casti.join("\\s+"), "gi");
            let m;
            while ((m = re.exec(radek))) {

                const dalsi = radek.charAt(m.index + m[0].length);
                if (dalsi && /[^\W\d_]/u.test(dalsi)) continue;
                out.push({ radek: i + 1, textRadku: radek,
                           od: pozice + m.index, do: pozice + m.index + m[0].length,
                           odVRadku: m.index, doVRadku: m.index + m[0].length });
                break;
            }
            pozice += radek.length + 1;
        });
        return out;
    }

    function chybejiciCarka(jmeno, idx) {
        if (!idx) return null;
        const slova = String(jmeno || "").trim().split(/\s+/).filter(Boolean);
        if (slova.length < 2) return null;

        const nalezena = [];
        for (let i = 1; i < slova.length; i++) {
            const a = slova.slice(0, i).join(" ");
            const b = slova.slice(i).join(" ");
            const zemA = idx[normalizeText(a)];
            const zemB = idx[normalizeText(b)];
            if (zemA && zemB) nalezena.push([zemA.zeme || a, zemB.zeme || b]);
        }
        return (nalezena.length === 1) ? nalezena[0] : null;
    }

    function chybyZapisu(data, idx, text, cast, vyresene) {
        const nalezy = [];
        const nenalezeno = (co) => [{ radek: 0, textRadku: co, od: 0, do: 0, odVRadku: 0, doVRadku: 0 }];

        if (idx) {
            const videne = {};
            data.sekce.forEach(sek => sek.radky.forEach(r => r.zeme.forEach(jmeno => {
                const klic = normalizeText(jmeno);
                if (idx[klic] || videne[klic]) return;
                videne[klic] = true;

                const carka = chybejiciCarka(jmeno, idx);

                const popis = carka
                    ? ("chybí čárka? → " + carka.join(","))
                    : "zem neznám";
                const kde = najdiVText(text, jmeno);
                (kde.length ? kde : nenalezeno(jmeno)).forEach(k => {
                    nalezy.push({ druh: "zem", popis: popis, cast: jmeno,
                                  navrh: carka || null,
                                  radek: k.radek, textRadku: k.textRadku, od: k.od, do: k.do,
                                  odVRadku: k.odVRadku, doVRadku: k.doVRadku });
                });
            })));
        }

        if (idx && cast) {
            kontrolaOs(data, cast, idx).forEach(n => {
                if (n.druh !== "konflikt") return;
                if (vyresene && vyresene[klicOsy(n)]) return;
                const zkr = window.DarkElfUtils.Spells.zkratka(n.kouzlo);

                const kde = najdiVText(text, n.zeme);
                const k = (kde.length ? kde : nenalezeno(n.zeme))[0];
                nalezy.push({
                    druh: "osa", cast: n.zeme, osaNalez: n,
                    popis: "letí " + n.zdroje.join(", ") + ", list chce " + zkr
                           + " — co je omyl? (" + dovetekKonfliktu(n, zkr) + ")",
                    radek: k.radek, textRadku: k.textRadku, od: k.od, do: k.do,
                    odVRadku: k.odVRadku, doVRadku: k.doVRadku });
            });
        }

        if (idx) {
            kontrolaOsVListu(data, idx).forEach(n => {
                const kde = najdiVText(text, n.zeme);
                const k = (kde.length ? kde : nenalezeno(n.zeme))[0];
                nalezy.push({
                    druh: "osaList", cast: n.zeme, osaNalez: n, popis: n.popis,
                    radek: k.radek, textRadku: k.textRadku, od: k.od, do: k.do,
                    odVRadku: k.odVRadku, doVRadku: k.doVRadku });
            });
        }

        (data.nezarazeno || []).forEach(line => {
            const kde = najdiVText(text, line);
            const k = (kde.length ? kde : nenalezeno(line))[0];
            nalezy.push({ druh: "radek", popis: duvodNezarazeni(data, line), cast: line,
                          radek: k.radek, textRadku: k.textRadku, od: k.od, do: k.do,
                          odVRadku: k.odVRadku, doVRadku: k.doVRadku });
        });

        nalezy.sort((a, b) => (a.radek - b.radek) || (a.od - b.od));
        return nalezy;
    }

    function kroku(n) {
        return n + " " + (n === 1 ? "krok" : (n >= 2 && n <= 4) ? "kroky" : "kroků");
    }

    function dovetekKonfliktu(n, zkr) {
        if (n.vysledek === "nic") {
            return "žlutou to nepřebiješ, letí " + kroku(n.dolu) + " dolů";
        }
        if (n.vysledek === "neutral") return zkr + " to srazí jen na neutrál";
        const nyni = (n.radek && n.radek.nasobek) || 1;
        return (Math.abs(n.zbyva) > nyni) ? ("jinak " + Math.abs(n.zbyva) + "×") : "stačí, jak je psáno";
    }

    function klicNasobku(kouzla, nasobek) { return "nasobek|" + kouzla.join("+") + "|" + nasobek; }

    function otazkyNasobku(data, text) {
        return (data && data.nejistyNasobek || []).map(n => {
            const kde = najdiVText(text, n.text);
            const k = kde.length ? kde[0]
                : { radek: 0, textRadku: n.text, od: 0, do: 0,
                    odVRadku: 0, doVRadku: String(n.text).length };
            return { klic: n.klic, text: n.text, kouzla: n.kouzla, nasobek: n.nasobek,
                     popis: "co z toho má být " + n.nasobek + "×?",
                     radek: k.radek, textRadku: k.textRadku, od: k.od, do: k.do,
                     odVRadku: k.odVRadku, doVRadku: k.doVRadku };
        });
    }

    function duvodNezarazeni(data, line) {
        const ceka = (data && data.nejistyNasobek || [])
            .some(n => (n.radky || []).indexOf(line) > -1);
        return ceka ? "čeká na rozhodnutí o násobku" : "nepoznal jsem kouzlo";
    }

    function otazkySekci(data, text) {
        return (data && data.nejistaSekce || []).map(n => {
            const kde = najdiVText(text, n.text);
            const k = kde.length ? kde[0]
                : { radek: 0, textRadku: n.text, od: 0, do: 0,
                    odVRadku: 0, doVRadku: String(n.text).length };
            return { klic: n.klic, text: n.text,
                     popis: "nadpis, kterému nerozumím — kategorie, nebo hráč?",
                     radek: k.radek, textRadku: k.textRadku, od: k.od, do: k.do,
                     odVRadku: k.odVRadku, doVRadku: k.doVRadku };
        });
    }

    function otazkyKRozhodnuti(data, text) {
        return (data.nejista || []).map(n => {
            const kde = najdiVText(text, n.text);
            const k = kde.length ? kde[0]
                : { radek: 0, textRadku: n.text, od: 0, do: 0,
                    odVRadku: 0, doVRadku: String(n.text).length };
            return { klic: n.klic, text: n.text, kandidati: n.kandidati || [],
                     popis: "hráč, nebo poznámka?",
                     radek: k.radek, textRadku: k.textRadku, od: k.od, do: k.do,
                     odVRadku: k.odVRadku, doVRadku: k.doVRadku };
        });
    }

    function klicHlidani(r) {
        return [r.kouzlo ? r.kouzlo.nazev : "", r.mo || "", r.nasobek || 1,
                r.skmax ? "SKmax" : "", r.skMin || ""].join("|");
    }

    function maMOiSK(r) {
        return !!(r && (r.skmax || r.skMin) && r.mo);
    }

    function hlidaPodleMO(r, volby) {
        return maMOiSK(r) && (volby || {})[klicHlidani(r)] === "mo";
    }

    function skPlati(r, volby) {
        return !!(r && (r.skmax || r.skMin)) && !hlidaPodleMO(r, volby);
    }

    function procMO(stav, haj, presne, nadhodnoceno) {
        const vety = [];
        if (stav.neutralka) {
            vety.push(nadhodnoceno ? "Neobsazená země má menší obranu, než je v listu. Stačí slabší kouzlo."
                                   : "Neobsazená země, obranu jsem spočítal z jejích mágů a domů.");
        } else {
            if (stav.vez && stav.vez.magMul > 1) vety.push("Stojí tam " + stav.vez.cz + (presne ? "." : " a je v ní vojsko, dohodou bereme aspoň tolik."));
            else if (stav.vez && stav.vez.magAdd) vety.push("Stojí tam " + stav.vez.cz + " (+" + stav.vez.magAdd + ").");
            if (stav.zdroj === "private" && stav.magu) vety.push("Doma jsou mágové.");
            if (stav.hrdina) vety.push("Brání tam hrdina s magickou obranou.");
        }
        if (haj) vety.push("Počítám s magickým hájem (+10 proti červeným kouzlům).");
        return vety.join(" ") || "Podle mapy.";
    }

    function skupinyMO(nesedi) {
        const BARVY = ["#ffe500", "#00e5ff", "#ff7ad9", "#7dff6a", "#ffa040", "#c9a0ff"];
        const cislo = mo => (mo && /^MO/.test(mo)) ? mo.replace(/^MO/, "") : "0";
        const podle = {}, poradi = [];
        nesedi.forEach(n => {
            const r = n.radek, S = window.DarkElfUtils.Spells;
            const kouzlo = (r.nasobek > 1 ? r.nasobek + "×" : "") + variantyRadku(r).map(x => S.zkratka(x)).join("/");
            const klic = [kouzlo, r.kat, cislo(n.vListu), n.proc].join("|");
            if (!podle[klic]) {
                podle[klic] = { klic: klic, barva: BARVY[poradi.length % BARVY.length], kouzlo: kouzlo, kat: r.kat || "",
                                zListu: cislo(n.vListu), proc: n.proc, nalezy: [] };
                poradi.push(podle[klic]);
            }
            podle[klic].nalezy.push(n);
        });
        poradi.forEach(g => {
            const cile = g.nalezy.map(n => n.mapa), od = Math.min.apply(null, cile), kam = Math.max.apply(null, cile);
            g.na = (od === kam) ? cislo(g.nalezy[0].navrh) : od + " až " + kam;
        });
        return poradi;
    }

    function kontrolaMO(data, idx, den, volby) {
        const nesedi = [], neznameZeme = [], neovereno = [];
        let ok = 0;

        data.sekce.forEach(sek => {
            sek.radky.forEach(r => {

                if (skPlati(r, volby)) return;

                r.zeme.forEach(jmeno => {
                    const rozsah = pozadavekZeme(r, jmeno) || { min: 0, max: 0, implicitni: true };
                    const z = idx[normalizeText(jmeno)];
                    if (!z) { neznameZeme.push(jmeno); return; }

                    const stav = moZeme(z, den);

                    if (stav.neutralka && r.kat === KAT_ZAKOUZLENO) { ok++; return; }

                    const hajInfo = hajZeme(z, r.kouzlo.typ, r, jmeno);
                    const haj = hajInfo.mo;

                    const vezPopis = (stav.neutralka
                            ? ("neobsazená země · spočítáno z " + stav.magu + " mágů a "
                               + stav.domku + " domů")
                            : ((stav.vez ? (stav.vez.cz + " +" + (stav.vez.magAdd || 0)) : "žádná věž")
                               + (stav.zdroj === "private" ? (" · spočítáno z " + stav.magu + " mágů doma") : "")
                               + (stav.hrdina ? (" · hrdina +" + stav.hrdina + " % mag. obrany") : "")))
                        + (haj ? (" + " + hajInfo.popis) : "");

                    if (stav.jistota === "nezname" || stav.mo == null) {
                        neovereno.push({ zeme: z.zeme, id: z.id,
                                         duvod: stav.neutralka
                                             ? popisDuvoduNeu(stav.duvod)
                                             : ((stav.vez ? stav.vez.cz : "věž") + " — nespočítám") });
                        return;
                    }

                    const cekano = stav.mo + haj;
                    const presne = (stav.jistota === "presna");

                    const bezVojskaPopis = (presne && stav.zdroj !== "private") ? ", bez vojska" : "";

                    const podceneno = rozsah.max < cekano;
                    const nadhodnoceno = !!stav.neutralka && rozsah.min > cekano;
                    if (podceneno || nadhodnoceno) {

                        const plus = (presne || stav.neutralka) ? "" : "+";
                        nesedi.push({ zeme: z.zeme, id: z.id, vListu: r.mo || "bez MO (= 0)", mapa: cekano, radek: r, sekce: sek,
                                      navrh: "MO" + cekano + plus,

                                      ent: haj > 0,
                                      smer: nadhodnoceno ? "nad" : "pod",
                                      duvod: vezPopis + bezVojskaPopis,
                                      proc: procMO(stav, haj, presne, nadhodnoceno),
                                      popis: vezPopis + (stav.neutralka
                                          ? (" → MO je " + cekano
                                             + (nadhodnoceno ? ", v listu je víc (zbytečná mana)" : ""))
                                          : (presne
                                              ? (bezVojskaPopis + " → MO je přesně " + cekano)
                                              : (stav.jistota === "odhad"
                                                  ? (" s vojskem → dohodou bereme aspoň " + cekano)
                                                  : (" → MO nemůže být pod " + cekano)))) });
                    } else ok++;
                });
            });
        });

        return { nesedi: nesedi, neznameZeme: neznameZeme, ok: ok, neovereno: neovereno };
    }

    function nizsiKategorie(kat) {
        const i = KAT_PEVNE.indexOf(kat);
        const konec = KAT_PEVNE.indexOf("Prio 3");
        if (i === -1 || i >= konec) return (i === -1) ? "Prio 2" : kat;
        return KAT_PEVNE[i + 1];
    }

    function navrhyZakouzleno(data, cast, idx, volby) {
        const out = [];
        jizZakouzlenoVPlanu(data, cast, idx).forEach(n => {
            const v = vyhodnotSeslani(n, idx, prahSKmaxSily(cast), volby);
            const typ = v.typ, pozadavek = v.pozadavek, stav = v.stav;

            if (!v.splnil) return;

            if (n.pocet < n.potreba) return;

            if (v.jisteOdrazeno) return;

            const padaNiz = !!n.radek.plusy && !v.slaboProSKmax;
            const kam = padaNiz
                ? nizsiKategorie(n.radek.kat)
                : (v.slaboProSKmax ? KAT_JISTOTA : KAT_ZAKOUZLENO);

            if (n.radek.kat === kam && !padaNiz) return;

            out.push({ zeme: n.zeme, id: n.id, kouzlo: n.kouzlo, sila: n.sila, kouzlic: n.kouzlic,
                       radek: n.radek, sekce: n.sekce, kam: kam, pozadavek: pozadavek,
                       plusy: padaNiz ? (n.radek.plusy - 1) : null,
                       hotovo: padaNiz ? n.potreba : null,
                       mapa: stav ? stav.mo : null,

                       popis: "síla " + n.sila + (pozadavek > 0 ? (" na MO" + pozadavek) : "") });
        });
        return out;
    }

    function kouzlaZFormulare(doc) {
        const pocty = {}, poradi = [];
        for (let i = 1; i <= 5; i++) {
            const sel = doc.getElementById("K" + i);
            if (!sel || sel.selectedIndex < 0) continue;
            const volba = sel.options[sel.selectedIndex];
            const text = String((volba && volba.text) || "").replace(/\([^)]*\)\s*$/, "").trim();
            if (!text) continue;
            const kouzlo = window.DarkElfUtils.Spells.byName(text);
            if (!kouzlo || kouzlo.zbytek) continue;
            if (!pocty[kouzlo.nazev]) { pocty[kouzlo.nazev] = 0; poradi.push(kouzlo.nazev); }
            pocty[kouzlo.nazev]++;
        }
        return poradi.map(n => ({ nazev: n, typ: window.DarkElfUtils.Spells.LIST[n].typ,
                                  nasobek: pocty[n] }));
    }

    function spocitejFormular(doc) {
        const ta = doc.getElementById("textAreaMagic");
        const zeme = parseLands(ta ? ta.value : "");
        const polozky = [], poradi = [], pocty = {};
        let cenaZaKolo = 0, neznamaCena = false;

        for (let i = 1; i <= 5; i++) {
            const sel = doc.getElementById("K" + i);
            if (!sel || sel.selectedIndex < 0) continue;
            const volba = sel.options[sel.selectedIndex];
            const text = String((volba && volba.text) || "").trim();

            if (!text || String(sel.value) === "0") continue;

            const holy = text.replace(/\([^)]*\)\s*$/, "").trim();
            const kouzlo = window.DarkElfUtils.Spells.byName(holy);
            const nazev = (kouzlo && !kouzlo.zbytek) ? kouzlo.nazev : holy;
            if (!pocty[nazev]) { pocty[nazev] = 0; poradi.push(nazev); }
            pocty[nazev]++;

            const zaKus = cenaZOption(volba);
            if (zaKus == null) neznamaCena = true; else cenaZaKolo += zaKus;
        }

        poradi.forEach(n => polozky.push({ nazev: n, nasobek: pocty[n] }));
        const cena = (neznamaCena || !polozky.length) ? null : cenaZaKolo * zeme.length;
        const mana = aktualniMana();
        return { polozky: polozky, zeme: zeme, cena: cena, mana: mana,
                 zbude: (cena != null && mana != null) ? (mana - cena) : null };
    }

    function ctiPoleMO(text) {
        let t = String(text == null ? "" : text).trim();
        const MAX_RE = /(?:sk\s*)?(?:max|top|nejvy[sš][sš][ií])/ig;
        const skmax = MAX_RE.test(t);
        t = t.replace(MAX_RE, " ").replace(/[\s_,;]+/g, " ").trim();
        if (!t) return { mo: "", skmax: skmax, prazdne: !skmax, platne: true };
        const m = t.match(/^(?:mo\s*)?(\d+)(\+)?$/i);
        if (!m) return { mo: "", skmax: skmax, prazdne: false, platne: false };
        return { mo: "MO" + m[1] + (m[2] || ""), skmax: skmax, prazdne: false, platne: true };
    }

    function zemeMimoML(data, jmena) {
        const vRadcich = {}, vUtoku = {};
        ((data && data.sekce) || []).forEach(sek => (sek.radky || []).forEach(r =>
            (r.zeme || []).forEach(z => { vRadcich[normalizeText(z)] = true; })));
        ((data && data.hraci) || []).forEach(h =>
            (h.mimo || []).forEach(z => { vUtoku[normalizeText(z)] = true; }));
        const out = { mimo: [], vML: [], utok: [] }, videno = {};
        (jmena || []).forEach(j => {
            const k = normalizeText(j);
            if (!k || videno[k]) return;
            videno[k] = true;
            if (vRadcich[k]) out.vML.push(j);
            else if (vUtoku[k]) out.utok.push(j);
            else out.mimo.push(j);
        });
        return out;
    }

    function navrhZFormulare(kouzla, zeme, idx) {
        const out = [];

        kouzla.forEach((k, skupina) => {
            const podleMO = {}, poradi = [];
            zeme.forEach(jmeno => {
                const z = idx ? idx[normalizeText(jmeno)] : null;
                const stav = z ? moProTyp(z, k.typ) : null;

                const pevna = stav && (stav.jistota === "presna" || stav.neutralka);
                const mo = (stav && stav.mo != null)
                    ? ("MO" + stav.mo + (pevna ? "" : "+"))
                    : "";
                if (!podleMO[mo]) { podleMO[mo] = []; poradi.push(mo); }
                podleMO[mo].push(jmeno);
            });
            poradi.forEach(mo => {
                out.push({ kouzlo: k.nazev, typ: k.typ, nasobek: k.nasobek,
                           mo: mo, zeme: podleMO[mo], skupina: skupina });
            });
        });
        return out;
    }

    function najdiRadekZeme(data, kouzloNazev, jmeno) {
        const cil = normalizeText(jmeno);
        let out = null;
        ((data && data.sekce) || []).forEach(sek => sek.radky.forEach(r => {
            if (out || !r.kouzlo || r.kouzlo.nazev !== kouzloNazev) return;
            for (let i = 0; i < r.zeme.length; i++) {
                if (normalizeText(r.zeme[i]) === cil) { out = { radek: r, sekce: sek }; return; }
            }
        }));
        return out;
    }

    function souhrnClenu(cast) {
        const out = ((cast && cast.clenove) || []).map(c => ({
            jmeno: c.jmeno,
            zbyva: Math.max(0, (c.celkem || 0) - (c.seslano || 0)),
            silaMin: c.silaMin || 0,
            silaMax: c.silaMax || 0
        }));
        out.sort((a, b) => ((b.zbyva > 0) - (a.zbyva > 0))
                           || (b.silaMax - a.silaMax)
                           || (b.zbyva - a.zbyva));
        return out;
    }

    function vyhodnotSeslani(n, idx, prahSK, volby) {
        const typ = n.radek.kouzlo.typ;
        const pozadavek = (pozadavekZeme(n.radek, n.zeme) || { min: 0 }).min;
        const z = idx ? idx[normalizeText(n.zeme)] : null;
        const stav = z ? moProTyp(z, typ, n.radek, n.zeme) : null;
        const presne = !!stav && stav.jistota === "presna" && stav.mo != null;
        const projde = !!stav && stav.mo != null && projdeObranou(n.sila, stav.mo, typ);

        const skZde = skPlati(n.radek, volby);
        const slaboProSKmax = !!n.radek.skmax && skZde && prahSK > 0 && n.sila < prahSK;

        const slaboProSKmin = !!n.radek.skMin && skZde && n.sila < n.radek.skMin;

        return { typ: typ, pozadavek: pozadavek, stav: stav,
                 prahSK: prahSK || 0,
                 slaboProSKmax: slaboProSKmax,
                 slaboProSKmin: slaboProSKmin,
                 splnil: projdeObranou(n.sila, pozadavek, typ) && !slaboProSKmin,
                 jisteOdrazeno: presne && !projde,
                 jisteProslo: presne && projde };
    }

    function dodaneKroky(cast, zemeId, pozadavek) {
        const S = window.DarkElfUtils.Spells;
        const out = { osy: { porodnost: 0, zlato: 0, mana: 0 }, drzi: {}, leci: {}, zdroje: [],

                      nahoru: { porodnost: 0, zlato: 0, mana: 0 },
                      dolu: { porodnost: 0, zlato: 0, mana: 0 } };

        ((cast && cast.kouzla) || []).forEach(k => {
            if (k.zemeId !== zemeId) return;
            if (pozadavek > 0 && k.sila != null && !projdeObranou(k.sila, pozadavek, k.typ)) return;

            const kroky = S.kroky(k.kouzlo);
            if (kroky) {
                Object.keys(kroky).forEach(osa => {
                    out.osy[osa] += kroky[osa];
                    if (kroky[osa] > 0) out.nahoru[osa] += kroky[osa];
                    else out.dolu[osa] -= kroky[osa];
                });
                out.zdroje.push(k.kouzlo);
            }
            (S.DRZI_OSU[k.kouzlo] || []).forEach(osa => { out.drzi[osa] = k.kouzlo; });
            (S.LECI_OSU[k.kouzlo] || []).forEach(osa => { out.leci[osa] = k.kouzlo; });
        });
        return out;
    }

    function postupRadku(r, cast, zemeId, pozadavek) {
        const nazvy = variantyRadku(r);
        const proslo = ((cast && cast.kouzla) || []).filter(k =>
            k.zemeId === zemeId && nazvy.indexOf(k.kouzlo) !== -1
            && !(pozadavek > 0 && k.sila != null && !projdeObranou(k.sila, pozadavek, k.typ))).length;
        const hotovo = r.hotovo || 0, nasobek = r.nasobek || 1;
        const ted = Math.min(nasobek, Math.max(0, proslo - hotovo));
        return { ted: ted, ceka: nasobek - ted, celkem: hotovo + nasobek };
    }

    function slucOsy(nalezy) {
        const skupiny = {}, poradi = [];
        (nalezy || []).forEach(n => {
            const klic = [n.id, n.kouzlo, n.druh, n.pozadovano, n.zbyva, n.popis].join("|");
            if (!skupiny[klic]) {
                skupiny[klic] = Object.assign({}, n, { osy: [] });
                poradi.push(klic);
            }
            skupiny[klic].osy.push(n.osa);
        });
        return poradi.map(k => skupiny[k]);
    }

    function kontrolaOs(data, cast, idx) {
        const S = window.DarkElfUtils.Spells;
        const nalezy = [];

        ((data && data.sekce) || []).forEach(sek => sek.radky.forEach(r => {
            if (r.kat === KAT_ZAKOUZLENO) return;
            const kroky = S.kroky(r.kouzlo.nazev);
            if (!kroky) return;

            r.zeme.forEach(jmeno => {
                const z = idx[normalizeText(jmeno)];
                if (!z) return;
                const pozadavek = (pozadavekZeme(r, jmeno) || { min: 0 }).min;
                const dodano = dodaneKroky(cast, z.id, pozadavek);

                const postup = postupRadku(r, cast, z.id, pozadavek);
                if (!postup.ceka) return;

                Object.keys(kroky).forEach(osa => {

                    const pozadovano = kroky[osa] * postup.celkem;
                    const jizDodano = dodano.osy[osa];

                    if (dodano.drzi[osa]) {
                        nalezy.push({ zeme: jmeno, id: z.id, kouzlo: r.kouzlo.nazev, osa: osa,
                                      druh: "drzi", pozadovano: pozadovano, zbyva: 0, radek: r,
                                      popis: dodano.drzi[osa] + " drží " + osa + " — tenhle krok nic neudělá" });
                        return;
                    }

                    if (dodano.leci[osa] && pozadovano < 0) {
                        nalezy.push({ zeme: jmeno, id: z.id, kouzlo: r.kouzlo.nazev, osa: osa,
                                      druh: "leci", pozadovano: pozadovano, zbyva: 0, radek: r,
                                      popis: dodano.leci[osa] + " " + osa + " vyléčí — tenhle krok nic neudělá" });
                        return;
                    }

                    if (!jizDodano) return;

                    if ((jizDodano > 0) !== (pozadovano > 0)) {
                        const naSeslani = Math.abs(kroky[osa]) || 1;
                        let zbyva, vysledek;
                        if (pozadovano < 0) {

                            const kroku = Math.max(Math.abs(pozadovano), 2) - dodano.dolu[osa];
                            zbyva = -Math.max(0, Math.ceil(kroku / naSeslani));
                            vysledek = "dno";
                        } else {

                            const dolu = dodano.dolu[osa];
                            zbyva = (dolu <= 1) ? 1 : 0;
                            vysledek = (dolu <= 1) ? "neutral" : "nic";
                        }
                        nalezy.push({ zeme: jmeno, id: z.id, kouzlo: r.kouzlo.nazev, osa: osa,
                                      druh: "konflikt", pozadovano: pozadovano,
                                      dodano: jizDodano, zdroje: dodano.zdroje.slice(),
                                      dolu: dodano.dolu[osa], vysledek: vysledek,
                                      zbyva: zbyva, radek: r, sekce: sek,
                                      popis: "na zem letí " + dodano.zdroje.join(", ")
                                             + " — táhne " + osa + " opačně" });
                        return;
                    }

                    const zbyvaKroku = pozadovano - jizDodano;
                    const uzStaci = (pozadovano > 0) ? (zbyvaKroku <= 0) : (zbyvaKroku >= 0);
                    const naSeslani = Math.abs(kroky[osa]) || 1;
                    const zbyvaSeslani = Math.sign(zbyvaKroku)
                        * Math.ceil(Math.abs(zbyvaKroku) / naSeslani);

                    if (uzStaci || Math.abs(zbyvaSeslani) < postup.ceka) {
                        nalezy.push({ zeme: jmeno, id: z.id, kouzlo: r.kouzlo.nazev, osa: osa,
                                      druh: uzStaci ? "netreba" : "mene",
                                      ceka: postup.ceka, vlastni: postup.ted,
                                      pozadovano: pozadovano, dodano: jizDodano,
                                      zdroje: dodano.zdroje.slice(),
                                      zbyva: uzStaci ? 0 : zbyvaSeslani, radek: r, sekce: sek,
                                      popis: dodano.zdroje.join(", ") + " už letí" });
                    }
                });
            });
        }));

        return nalezy;
    }

    const SKALY_JEDNA_OSA = { "-1": { porodnost: "Nespokojenost", zlato: "Krupobití", mana: "Magický vír" }, "1": { porodnost: "Spokojenost", zlato: "Příznivé počasí", mana: "Magické klima" } };

    function zbyvaKrokuNaOsach(r, jmeno, cast, idx) {
        const S = window.DarkElfUtils.Spells;
        const kroky = r && r.kouzlo ? S.kroky(r.kouzlo.nazev) : null;
        const z = (kroky && idx) ? idx[normalizeText(jmeno)] : null;
        if (!z) return null;
        const pozadavek = (pozadavekZeme(r, jmeno) || { min: 0 }).min;
        const dodano = dodaneKroky(cast, z.id, pozadavek);
        const postup = postupRadku(r, cast, z.id, pozadavek);
        const out = {};
        let smer = 0;
        const osy = Object.keys(kroky);
        for (let i = 0; i < osy.length; i++) {
            const osa = osy[i];
            if (dodano.drzi[osa]) return null;

            const chce = kroky[osa] * postup.celkem;
            const uz = dodano.osy[osa] || 0;
            if (uz && (uz > 0) !== (chce > 0)) return null;
            smer = Math.sign(chce);

            out[osa] = (dodano.leci[osa] && chce < 0) ? 0 : Math.max(0, Math.abs(chce) - Math.abs(uz));
        }

        let seslani = 0;
        osy.forEach(o => {
            seslani = Math.max(seslani, Math.ceil(out[o] / (Math.abs(kroky[o]) || 1)));
        });
        return { smer: smer, osy: out, vlastni: postup.ted, seslani: seslani };
    }

    function nahradniKouzla(r, zbyva, cenik) {
        const S = window.DarkElfUtils.Spells;
        if (!r || !zbyva || !zbyva.smer) return [];

        const cenaKouzla = (nazev) => {
            const z = cenik ? cenik(nazev) : null;
            return (z == null)
                ? { cena: (S.LIST[nazev] || {}).cena || 0, presna: false }
                : { cena: z, presna: true };
        };
        const osy = Object.keys(zbyva.osy);
        if (osy.length < 2) return [];
        const hodnoty = osy.map(o => zbyva.osy[o]);
        const max = Math.max.apply(null, hodnoty);
        if (max === 0) return [];

        const jedna = SKALY_JEDNA_OSA[String(zbyva.smer)];
        const cele = (zbyva.smer < 0) ? "Kletba" : "Požehnání";
        const out = [];
        const pridej = (kouzla) => {
            const k = kouzla.filter(x => x.nasobek > 0);
            if (!k.length) return;
            if (k.length === 1 && k[0].nazev === r.kouzlo.nazev
                && k[0].nasobek === (r.nasobek || 1)) return;
            const klic = k.map(x => x.nasobek + "×" + x.nazev).join("+");
            if (out.some(m => m.klic === klic)) return;
            const ceny = k.map(x => cenaKouzla(x.nazev));
            out.push({ klic: klic, kouzla: k,
                       seslani: k.reduce((a, x) => a + x.nasobek, 0),

                       presna: ceny.every(c => c.presna),
                       cena: k.reduce((a, x, i) => a + ceny[i].cena * x.nasobek, 0) });
        };

        pridej(osy.map(o => ({ nazev: jedna[o], nasobek: zbyva.osy[o] })));
        pridej([{ nazev: cele, nasobek: 1 }]
            .concat(osy.map(o => ({ nazev: jedna[o], nasobek: Math.max(0, zbyva.osy[o] - 1) }))));
        if (zbyva.smer < 0 && max >= 2) pridej([{ nazev: "Dvojitá kletba", nasobek: Math.ceil(max / 2) }]);
        else pridej([{ nazev: cele, nasobek: max }]);

        return out.sort((a, b) => (a.cena - b.cena) || (a.seslani - b.seslani));
    }

    function nahradKouzloNaZemi(radek, sekce, jmeno, kouzla) {
        const S = window.DarkElfUtils.Spells;
        const nove = (kouzla || []).map(k => radekProZem(radek, jmeno,
            { kouzlo: S.byName(k.nazev), nasobek: k.nasobek, varianty: null }));
        const jm = normalizeText(jmeno);
        radek.zeme = radek.zeme.filter(z => normalizeText(z) !== jm);
        if (radek.moZeme) delete radek.moZeme[jm];
        nove.forEach(n => sekce.radky.push(n));
        sekce.radky = slucRadky(sekce.radky.filter(x => x.zeme.length || x !== radek));
    }

    function stitekRadku(r) {
        if (!r || !r.kouzlo) return "";
        let t = window.DarkElfUtils.Spells.zkratka(r.kouzlo.nazev);
        if (r.mo) t += "_" + r.mo;
        else if (r.neu) t += "_neu";
        if (r.ent && r.mo) t += "_ent";
        return (r.nasobek > 1 ? (r.nasobek + "×") : "") + t;
    }

    function kontrolaOsVListu(data, idx) {
        const S = window.DarkElfUtils.Spells;
        const zeme = {};

        ((data && data.sekce) || []).forEach(sek => sek.radky.forEach(r => {

            if (r.kat === KAT_ZAKOUZLENO) return;
            const kroky = S.kroky(r.kouzlo.nazev);
            if (!kroky) return;

            r.zeme.forEach(jmeno => {
                const z = idx[normalizeText(jmeno)];
                if (!z) return;
                const zaznam = zeme[z.id] || (zeme[z.id] = { jmeno: jmeno, osy: {} });

                Object.keys(kroky).forEach(osa => {
                    const o = zaznam.osy[osa]
                        || (zaznam.osy[osa] = { nahoru: 0, dolu: 0, zdroje: [], radky: [], podleKat: {} });

                    if (kroky[osa] > 0) o.nahoru++; else o.dolu++;

                    const kat = r.kat || katRadku(sek.nazev, r.prio, "");
                    const smer = kroky[osa] > 0 ? "+" : "-";
                    o.podleKat[kat + smer] = (o.podleKat[kat + smer] || 0) + 1;
                    const zkr = (r.nasobek > 1 ? r.nasobek + "×" : "") + S.zkratka(r.kouzlo.nazev);
                    if (o.zdroje.indexOf(zkr) === -1) o.zdroje.push(zkr);

                    if (!o.radky.some(x => x.radek === r)) {
                        o.radky.push({ zkr: zkr, stitek: stitekRadku(r), radek: r, sekce: sek });
                    }
                });
            });
        }));

        const nalezy = [];
        Object.keys(zeme).forEach(id => {
            const z = zeme[id];
            const proti = [], dvakrat = [];
            let zdroje = [];

            const radky = [];
            Object.keys(z.osy).forEach(osa => {
                const o = z.osy[osa];
                if (o.nahoru && o.dolu) proti.push(osa);
                else if (Object.keys(o.podleKat).some(k => o.podleKat[k] > 1)) dvakrat.push(osa);
                else return;
                o.zdroje.forEach(s => { if (zdroje.indexOf(s) === -1) zdroje.push(s); });
                o.radky.forEach(x => { if (!radky.some(y => y.radek === x.radek)) radky.push(x); });
            });

            if (proti.length) {
                nalezy.push({ zeme: z.jmeno, id: Number(id), druh: "proti", osy: proti,
                              zdroje: zdroje, zdrojeRadky: radky,
                              popis: "list chce na " + proti.join(" a ") + " obojí ("
                                     + zdroje.join(" + ") + ") — co je omyl?" });
            } else if (dvakrat.length) {
                nalezy.push({ zeme: z.jmeno, id: Number(id), druh: "dvakrat", osy: dvakrat,
                              zdroje: zdroje, zdrojeRadky: radky,
                              popis: "zem je v listu dvakrát na " + dvakrat.join(" a ")
                                     + " (" + zdroje.join(" + ") + ") — druhý zápis nemá kam posunout" });
            }
        });

        return nalezy;
    }

    function kontrolaDobyvani(data, idx, utoky) {
        const S = window.DarkElfUtils.Spells;
        const nalezy = [];

        const vLomitkach = {};
        ((data && data.hraci) || []).forEach(h => {
            (h.mimo || []).forEach(j => { vLomitkach[normalizeText(j)] = h.jmeno; });
        });

        const cervenaNaSkaly = (r) => variantyRadku(r).some(nazev => {
            const info = S.LIST[nazev];
            return !!S.kroky(nazev) && !!info && info.typ === "cervene";
        });

        ((data && data.sekce) || []).forEach(sek => sek.radky.forEach(r => {
            if (r.kat === KAT_ZAKOUZLENO) return;
            if (!r.kouzlo || !cervenaNaSkaly(r)) return;
            r.zeme.forEach(jmeno => {
                const klic = normalizeText(jmeno);
                const z = idx ? idx[klic] : null;
                const utok = (z && utoky) ? (utoky[z.id] || [])[0] : null;
                const hrac = vLomitkach[klic];
                if (!hrac && !utok) return;
                nalezy.push({
                    zeme: jmeno, id: z ? z.id : null, kouzlo: r.kouzlo.nazev,

                    duvod: hrac ? "lomitka" : "utok",
                    hrac: hrac || (utok ? utok.obrance : ""),
                    sila: utok ? utok.sila : 0,
                    utocnik: utok ? utok.utocnik : "",
                    radek: r, sekce: sek
                });
            });
        }));
        return nalezy;
    }

    function neprosleVPlanu(data, cast, idx, volby) {
        const out = [];
        jizZakouzlenoVPlanu(data, cast, idx).forEach(n => {
            const v = vyhodnotSeslani(n, idx, prahSKmaxSily(cast), volby);

            const maloSeslani = n.pocet < n.potreba;
            if (v.splnil && !maloSeslani && !v.jisteOdrazeno) return;
            out.push({ zeme: n.zeme, id: n.id, kouzlo: n.kouzlo, sila: n.sila,
                       kouzlic: n.kouzlic, pozadavek: v.pozadavek,
                       pocet: n.pocet, potreba: n.potreba,
                       mapa: v.jisteOdrazeno ? v.stav.mo : null,

                       skMin: v.slaboProSKmin ? n.radek.skMin : 0,
                       duvod: !v.splnil ? "list" : (v.jisteOdrazeno ? "mapa" : "pocet") });
        });
        return out;
    }

    function kontrolaZakouzleno(data, cast, idx) {
        const seslani = seslaniPodleZeme(cast);
        const nalezy = [];
        let potvrzeno = 0, celkem = 0;

        ((data && data.sekce) || []).forEach(sek => {
            sek.radky.forEach(r => {
                if (r.kat !== KAT_ZAKOUZLENO) return;
                r.zeme.forEach(jmeno => {
                    const z = idx ? idx[normalizeText(jmeno)] : null;
                    if (!z || z.id == null) return;
                    celkem++;

                    const spolecne = { zeme: jmeno, id: z.id, kouzlo: r.kouzlo.nazev,
                                       radek: r, sekce: sek, kam: KAT_VYCHOZI };
                    const seznam = seslani[z.id + "|" + r.kouzlo.nazev] || [];
                    if (!seznam.length) {
                        nalezy.push(Object.assign({ sila: null, kouzlic: null,
                                                    pozadavek: null, duvod: "chybi" }, spolecne));
                        return;
                    }
                    potvrzeno++;

                    const pozadavek = (pozadavekZeme(r, jmeno) || { min: 0 }).min;
                    const proslo = seznam.filter(x => projdeObranou(x.sila, pozadavek, r.kouzlo.typ));
                    const nej = seznam.reduce((a, b) => (b.sila > a.sila ? b : a));
                    if (!proslo.length) {
                        nalezy.push(Object.assign({ sila: nej.sila, kouzlic: nej.kouzlic,
                                                    pozadavek: pozadavek, duvod: "list" }, spolecne));
                        return;
                    }

                    const potreba = r.nasobek || 1;
                    if (proslo.length >= potreba) return;
                    nalezy.push(Object.assign({ sila: nej.sila, kouzlic: nej.kouzlic,
                                                pozadavek: pozadavek, pocet: proslo.length,
                                                potreba: potreba, duvod: "pocet" }, spolecne));
                });
            });
        });
        return { nalezy: nalezy, potvrzeno: potvrzeno, celkem: celkem };
    }

    function jeCiziList(souhrn) {
        return !!souhrn && souhrn.celkem > 0 && souhrn.potvrzeno === 0;
    }

    function idsZListu(data, idx) {
        const out = {};
        if (!data || !idx) return out;
        data.sekce.forEach(sek => sek.radky.forEach(r => r.zeme.forEach(jmeno => {
            const z = idx[normalizeText(jmeno)];
            if (z && z.id != null) out[z.id] = true;
        })));
        return out;
    }

    function radekProZem(zdroj, jmeno, zmeny) {
        const z = zmeny || {};

        const zmenyPlatne = {};
        Object.keys(z).forEach(k => { if (z[k] !== undefined) zmenyPlatne[k] = z[k]; });

        const novy = Object.assign({}, zdroj, zmenyPlatne, { zeme: [jmeno], moZeme: {} });

        delete novy.nasobekZeme;

        const k = normalizeText(jmeno);
        const zavorka = (zdroj.moZeme || {})[k];
        if (zavorka && z.mo === undefined) novy.moZeme[k] = zavorka;
        return novy;
    }

    function kopieRadku(zdroj, zmeny) {
        const z = zmeny || {};
        const platne = {};
        Object.keys(z).forEach(k => { if (z[k] !== undefined) platne[k] = z[k]; });
        const novy = Object.assign({}, zdroj, platne);
        delete novy.nasobekZeme;
        return novy;
    }

    function presunKategorii(nalezy) {
        const dotcene = [], sekce = [];
        nalezy.forEach(n => {
            const jm = normalizeText(n.zeme);

            const zmeny = { kat: n.kam, prio: false };

            const doZak = (n.kam === KAT_ZAKOUZLENO), zeZak = (n.radek.kat === KAT_ZAKOUZLENO);
            if (doZak && !zeZak) {
                zmeny.poznamka = [n.radek.poznamkaNejista || "",
                                  n.radek.poznamka ? ('"' + n.radek.poznamka + '"') : ""]
                    .filter(Boolean).join(" ");
                zmeny.poznamkaNejista = "";
            } else if (zeZak && !doZak) {

                const u = vytahniUvozovky(n.radek.poznamka);
                const rovna = u.text.indexOf("= ");
                const zaRovnitkem = (rovna > -1) ? u.text.slice(rovna + 2).trim() : "";
                zmeny.poznamka = [zaRovnitkem, u.poznamka].filter(Boolean).join(" ");
                zmeny.poznamkaNejista = "";
            }

            if (n.plusy != null) { zmeny.plusy = n.plusy; zmeny.hotovo = n.hotovo; }
            const novy = radekProZem(n.radek, n.zeme, zmeny);
            n.radek.zeme = n.radek.zeme.filter(z => normalizeText(z) !== jm);

            if (n.radek.moZeme) delete n.radek.moZeme[jm];
            n.sekce.radky.push(novy);
            if (dotcene.indexOf(n.radek) === -1) dotcene.push(n.radek);
            if (sekce.indexOf(n.sekce) === -1) sekce.push(n.sekce);
        });
        sekce.forEach(sek => {
            sek.radky = slucRadky(sek.radky.filter(r => r.zeme.length || dotcene.indexOf(r) === -1));
        });
    }

    function presunZeme(polozky) {
        const dotcene = [], sekce = [];
        (polozky || []).forEach(p => {
            const jm = normalizeText(p.zeme);

            const novy = p.smazat ? null : radekProZem(p.radek, p.zeme, {
                kouzlo: p.kouzlo, mo: p.mo, nasobek: p.nasobek, ent: p.ent, skmax: p.skmax });
            p.radek.zeme = p.radek.zeme.filter(z => normalizeText(z) !== jm);
            if (p.radek.moZeme) delete p.radek.moZeme[jm];
            if (novy) p.sekce.radky.push(novy);
            if (dotcene.indexOf(p.radek) === -1) dotcene.push(p.radek);
            if (sekce.indexOf(p.sekce) === -1) sekce.push(p.sekce);
        });
        sekce.forEach(sek => {
            sek.radky = slucRadky(sek.radky.filter(r => r.zeme.length || dotcene.indexOf(r) === -1));
        });
    }

    function zvysNasobek(nalezy) {
        presunZeme((nalezy || [])

            .filter(n => Math.abs(n.zbyva) && Math.abs(n.zbyva) !== ((n.radek && n.radek.nasobek) || 1))
            .map(n => ({ zeme: n.zeme, radek: n.radek, sekce: n.sekce,
                         nasobek: Math.abs(n.zbyva) })));
    }

    function smazZeZeme(nalezy) {
        presunZeme((nalezy || [])
            .map(n => ({ zeme: n.zeme, radek: n.radek, sekce: n.sekce, smazat: true })));
    }

    function opravMO(nalezy) {
        presunZeme((nalezy || [])
            .map(n => ({ zeme: n.zeme, radek: n.radek, sekce: n.sekce, mo: n.navrh, ent: !!n.ent })));
    }

    function indexZemiPodleId(zeme) {
        const idx = {};
        (zeme || []).forEach(z => { if (z && z.id != null) idx[z.id] = z; });
        return idx;
    }

    function moProTyp(z, typ, r, jmeno) {
        const stav = moZeme(z);
        const haj = hajZeme(z, typ, r, jmeno).mo;
        const popis = (stav.vez ? (stav.vez.cz + " +" + (stav.vez.magAdd || 0)) : "žádná věž")
            + (stav.zdroj === "private" ? (" · spočítáno z " + stav.magu + " mágů doma") : "")
            + (stav.hrdina ? (" · hrdina +" + stav.hrdina + " %") : "")
            + (haj ? " + háj +10" : "");
        return { jistota: stav.jistota, mo: (stav.mo == null ? null : stav.mo + haj),
                 neutralka: !!stav.neutralka, popis: popis };
    }

    function projdeObranou(sila, mo, typ) {
        return (typ === "zlute") ? (sila > mo / 2) : (sila > mo);
    }

    const PRAH_SANCE = 0.5;

    function nejnizsiSK(mo, typ) {
        return Math.floor((typ === "zlute") ? (mo / 2) : mo) + 1;
    }

    function sanceNaSeslani(mo, typ, sk) {
        if (!sk || sk.min == null || sk.max == null || sk.max < sk.min) return null;
        const celkem = sk.max - sk.min + 1;
        if (celkem <= 0) return null;
        const projde = sk.max - Math.max(nejnizsiSK(mo, typ), sk.min) + 1;
        return Math.max(0, Math.min(1, projde / celkem));
    }

    function stupenSance(sance) {
        if (sance == null) return null;
        if (sance >= 1) return "jistota";
        return (Math.round(sance * 100) < PRAH_SANCE * 100) ? "nemacenu" : "hranicni";
    }

    function popisSance(mo, typ, sk) {
        const sance = sanceNaSeslani(mo, typ, sk);
        const stupen = stupenSance(sance);
        if (!stupen || stupen === "jistota") return "";
        return "Šance " + Math.round(sance * 100) + " % — potřeba SK aspoň " + nejnizsiSK(mo, typ)
            + ", tvoje SK je " + sk.min + "–" + sk.max
            + ((stupen === "nemacenu") ? ". Nejspíš zbytečná mana." : "");
    }

    function rasaRadku(r, ty) {
        if (!r || !r.kouzlo || !ty) return null;
        const L = window.DarkElfUtils.Spells.LIST;
        const nazvy = (r.varianty && r.varianty.length) ? r.varianty : [r.kouzlo.nazev];
        const rasy = nazvy.map(n => (L[n] && L[n].rasa) || null);
        if (rasy.every(x => !x)) return null;
        if (rasy.indexOf(ty) > -1) return { moje: true, kouzla: ty, ty: ty };
        if (rasy.some(x => !x)) return null;
        return { moje: false, kouzla: rasy.filter((x, i) => rasy.indexOf(x) === i).join("/"), ty: ty };
    }

    function rasaPrihlaseneho() {
        const U = window.DarkElfUtils;
        const r = (U.MapAPI && U.MapAPI.getMyRace) ? U.MapAPI.getMyRace() : null;
        if (!r) return null;
        const s = (U.Races && U.Races.byKey) ? U.Races.byKey(r.key) : null;
        return { id: s ? s.id : null, cz: r.cz };
    }

    async function nactiMOHrdinu(zeme, mojeId, vynutit) {
        const H = window.DarkElfUtils.HeroAPI;
        const out = {};
        if (!H || !H.getIds || !H.getStat || !zeme) return out;
        const kandidati = zeme.filter(z => z && z.private
            && (parseInt(z.private.doma_war3, 10) || 0) > 0);
        await Promise.all(kandidati.map(async z => {
            let ids = [];
            try { ids = (await H.getIds(z.id, !!vynutit)) || []; } catch (e) { ids = []; }
            let pct = 0;
            for (const id of ids) {
                let h = null;
                try { h = await H.getStat(String(id)); } catch (e) { h = null; }
                if (!h || h.stav !== "Brání zemi") continue;
                pct += (h.pctMagObrana || 0) * (hrdinaVlastnikaZeme(h, z, mojeId) ? 1 : 0.5);
            }
            if (pct) out[parseInt(z.id, 10)] = pct;
        }));
        return out;
    }

    function hrdinaVlastnikaZeme(h, z, mojeId) {
        const vlastnikZeme = (z && z.id_hrac != null) ? String(z.id_hrac) : "";
        const vlastnikHrdiny = (h.majitel === null)
            ? (mojeId != null ? String(mojeId) : "")
            : (h.majitelId != null ? String(h.majitelId) : "");
        if (vlastnikZeme && vlastnikHrdiny) return vlastnikZeme === vlastnikHrdiny;
        if (h.majitel && z && z.hrac) return h.majitel === z.hrac;
        return true;
    }

    function mojeSKZeSeznamu(cast, hlavicka) {
        const clenove = (cast && cast.clenove) || [];
        if (!clenove.length || !hlavicka) return null;
        const id = String(hlavicka.id_hrace == null ? "" : hlavicka.id_hrace);
        const jmeno = normalizeText(hlavicka.hrac || "");
        let ja = id ? clenove.filter(c => String(c.id) === id)[0] : null;
        if (!ja && jmeno) ja = clenove.filter(c => normalizeText(c.jmeno) === jmeno)[0];
        if (!ja || !ja.silaMax) return null;
        return { min: ja.silaMin || Math.round(ja.silaMax / 3), max: ja.silaMax };
    }

    function moZeListu(data, idx) {
        const out = {};
        if (!data || !idx) return out;
        data.sekce.forEach(sek => sek.radky.forEach(r => {
            r.zeme.forEach(jmeno => {
                const rozsah = pozadavekZeme(r, jmeno);
                if (!rozsah) return;
                const z = idx[normalizeText(jmeno)];
                if (!z || z.id == null) return;
                if (out[z.id] == null || out[z.id] < rozsah.min) out[z.id] = rozsah.min;
            });
        }));
        return out;
    }

    function kontrolaSily(cast, idxId, moListu) {
        const odrazi = [], nejiste = [], neovereno = [], neznameZeme = [];
        let projde = 0;

        ((cast && cast.kouzla) || []).forEach(k => {
            const z = idxId[k.zemeId];
            if (!z) { neznameZeme.push(k.zeme); return; }

            const stav = moProTyp(z, k.typ);
            if (stav.jistota === "nezname" || stav.mo == null) {
                neovereno.push({ zeme: k.zeme, id: k.zemeId, duvod: stav.popis + " — nespočítám" });
                return;
            }

            let mo = stav.mo, jistota = stav.jistota, popis = stav.popis;
            const zListu = moListu ? moListu[k.zemeId] : null;
            if (zListu != null && zListu > mo) {
                mo = zListu; jistota = "odhad";
                popis = stav.popis + " · v listu máš MO " + zListu;
            }

            const zaznam = { zeme: k.zeme, id: k.zemeId, kouzlo: k.kouzlo, typ: k.typ,
                             sila: k.sila, mo: mo, kouzlic: k.kouzlic, cil: k.cil };

            if (!projdeObranou(k.sila, mo, k.typ)) {
                zaznam.popis = popis + " → MO " + mo + ", síla " + k.sila
                    + (k.typ === "zlute" ? " (žluté, stačí víc než polovina)" : "");

                (jistota === "odhad" ? nejiste : odrazi).push(zaznam);
            } else if (jistota === "presna") {
                projde++;
            } else {

                zaznam.popis = popis + " → MO aspoň " + mo + ", vojsko ji může zvednout";
                nejiste.push(zaznam);
            }
        });

        return { odrazi: odrazi, nejiste: nejiste, projde: projde,
                 neovereno: neovereno, neznameZeme: neznameZeme };
    }

    function duplicityVAlianci(cast) {
        const podle = {}, poradi = [];
        ((cast && cast.kouzla) || []).forEach(k => {
            const klic = k.zemeId + "|" + k.kouzlo;
            if (!podle[klic]) { podle[klic] = { zeme: k.zeme, id: k.zemeId, kouzlo: k.kouzlo, kdo: [] }; poradi.push(klic); }
            podle[klic].kdo.push(k.kouzlic);
        });
        return poradi.map(k => podle[k]).filter(x => {
            const ruzni = x.kdo.filter((j, i) => x.kdo.indexOf(j) === i);
            return ruzni.length > 1;
        });
    }

    function seslaniPodleZeme(cast) {
        const mapa = {};
        ((cast && cast.kouzla) || []).forEach(k => {
            const klic = k.zemeId + "|" + k.kouzlo;
            (mapa[klic] = mapa[klic] || []).push(k);
        });
        return mapa;
    }

    function nejsilnejsiSeslani(cast) {
        const hotovo = {};
        ((cast && cast.kouzla) || []).forEach(k => {
            const klic = k.zemeId + "|" + k.kouzlo;
            const dosud = hotovo[klic];
            if (!dosud || k.sila > dosud.sila) hotovo[klic] = k;
        });
        return hotovo;
    }

    const VEZ_ZOBRAZ = { shrine: "OSV", small_tower: "MMV", medium_tower: "SMV", large_tower: "VMV", defense_tower: "OMV", temple: "chrám" };

    const NA_HRACE_KOUZLA = ["Krupobití", "Nespokojenost", "Kletba", "Dvojitá kletba"];

    function patriNaHrace(nazev) {
        return NA_HRACE_KOUZLA.indexOf(nazev) > -1;
    }

    const DAVKA_DO_UTOKU = "Do útoku";

    function zkratkaVeze(z) {
        const v = window.DarkElfUtils.parseTower(z && z.img_vez);
        return v ? (VEZ_ZOBRAZ[v.key] || v.cz) : "";
    }

    function nazevVeze(z) {
        const v = window.DarkElfUtils.parseTower(z && z.img_vez);
        return v ? v.cz : "žádná magická věž";
    }

    function skupinaMO(stav) {
        if (!stav || stav.mo == null) return "?";
        return "MO" + stav.mo + (stav.jistota === "presna" ? "" : "+");
    }

    function davkyProHrace(h, zeme, cast, utoky) {
        const mimo = {};
        (h.mimo || []).forEach(j => { mimo[normalizeText(j)] = true; });

        const hozeneNaZem = {};
        ((cast && cast.kouzla) || []).forEach(k => {
            const klic = String(k.zemeId);
            (hozeneNaZem[klic] = hozeneNaZem[klic] || []).push(k);
        });

        const jmenoHrace = normalizeText(h.jmeno);
        const skupiny = {}, poradi = [];
        let naMape = 0, mimoNalezeno = 0;

        (zeme || []).forEach(z => {
            if (!z || !z.hrac || normalizeText(z.hrac) !== jmenoHrace) return;
            naMape++;

            if (mimo[normalizeText(z.zeme)]) { mimoNalezeno++; return; }

            const stav = moProTyp(z, "cervene");

            const utok = utoky ? (utoky[z.id] || [])[0] : null;
            const klic = utok ? DAVKA_DO_UTOKU : skupinaMO(stav);
            if (!skupiny[klic]) {
                skupiny[klic] = utok
                    ? { klic: klic, mo: null, jistota: null, doUtoku: true, zeme: [] }
                    : { klic: klic, mo: stav.mo, jistota: stav.jistota, zeme: [] };
                poradi.push(klic);
            }

            const hozeno = (hozeneNaZem[String(z.id)] || []).map(k => {
                const moK = moProTyp(z, k.typ);
                return { kouzlo: k.kouzlo, kouzlic: k.kouzlic, sila: k.sila, typ: k.typ,
                         odrazeno: (moK.mo != null) && !projdeObranou(k.sila, moK.mo, k.typ) };
            });

            const zlute = hozeno.filter(x => x.typ === "zlute" && !x.odrazeno);

            const nase = hozeno.filter(x => patriNaHrace(x.kouzlo));

            skupiny[klic].zeme.push({
                jmeno: z.zeme, id: z.id, vez: zkratkaVeze(z), vezNazev: nazevVeze(z),

                nulka: !z.land_power,

                utok: utok || null,
                hozeno: nase, zlute: zlute,
                hotovo: nase.some(x => !x.odrazeno),
                odrazeno: nase.length > 0 && nase.every(x => x.odrazeno)
            });
        });

        poradi.sort((a, b) => {
            const A = skupiny[a], B = skupiny[b];

            if (!!A.doUtoku !== !!B.doUtoku) return A.doUtoku ? 1 : -1;

            if (A.mo == null) return 1;
            if (B.mo == null) return -1;

            const pa = (A.jistota === "presna") ? 0 : 1;
            const pb = (B.jistota === "presna") ? 0 : 1;
            if (pa !== pb) return pa - pb;
            return A.mo - B.mo;
        });

        return {
            jmeno: h.jmeno, vListu: h.pocet, naMape: naMape,
            mimo: (h.mimo || []).slice(), mimoNalezeno: mimoNalezeno,
            poznamka: h.poznamka || "",
            skupiny: poradi.map(k => {
                const sk = skupiny[k];

                sk.kNalozeni = sk.zeme.filter(x => !x.hotovo && !x.zlute.length)
                                      .map(x => x.jmeno);

                sk.hotove = sk.zeme.filter(x => x.hotovo).map(x => x.jmeno);
                return sk;
            })
        };
    }

    function utokyKRozhodnuti(hraci, zeme, cast, utoky) {
        const out = [];
        if (!utoky || !zeme) return out;
        (hraci || []).forEach(h => {
            davkyProHrace(h, zeme, cast, utoky).skupiny.forEach(sk => {
                if (!sk.doUtoku) return;
                sk.zeme.forEach(z => out.push({
                    hrac: h, jmeno: h.jmeno, zeme: z.jmeno, id: z.id,
                    sila: z.utok ? z.utok.sila : 0,
                    utocnik: z.utok ? z.utok.utocnik : ""
                }));
            });
        });
        return out;
    }

    function souhrnProHrace(v) {
        const lide = {}, poradi = [];
        let vsech = 0, nulek = 0, dostalo = 0, mimoNulky = false;

        ((v && v.skupiny) || []).forEach(sk => {
            sk.zeme.forEach(z => {
                if (z.zlute.length) return;
                vsech++;
                if (z.nulka) nulek++;

                const prosla = z.hozeno.filter(x => !x.odrazeno);
                if (!prosla.length) return;
                dostalo++;
                if (!z.nulka) mimoNulky = true;

                prosla.forEach(x => {
                    let c = lide[x.kouzlic];
                    if (!c) {
                        c = lide[x.kouzlic] = { kouzla: [], zemi: {}, mimo: false };
                        poradi.push(x.kouzlic);
                    }
                    const zk = window.DarkElfUtils.Spells.zkratka(x.kouzlo);
                    if (c.kouzla.indexOf(zk) === -1) c.kouzla.push(zk);
                    c.zemi[normalizeText(z.jmeno)] = true;
                    if (!z.nulka) c.mimo = true;
                });
            });
        });
        if (!poradi.length) return "";

        const hlavy = {}, poradiHlav = [];
        poradi.forEach(kdo => {
            const c = lide[kdo];

            const slovo = (Object.keys(c.zemi).length === vsech) ? " plošně"
                        : (c.mimo ? "" : " nulky");
            const hlava = c.kouzla.join(", ") + slovo;
            if (!hlavy[hlava]) { hlavy[hlava] = []; poradiHlav.push(hlava); }
            hlavy[hlava].push(kdo);
        });
        const casti = poradiHlav.map(h => h + " by " + hlavy[h].join(", "));

        const jmenovatel = mimoNulky ? vsech : nulek;
        const chybi = jmenovatel - dostalo;
        return casti.join(" · ")
             + (chybi > 0 ? (" (chybí " + chybi + " z " + jmenovatel + ")") : "");
    }

    function dopiskyProHrace(hraci, zeme, cast) {
        const out = {};
        if (!zeme || !(cast && cast.kouzla && cast.kouzla.length)) return out;
        (hraci || []).forEach(h => {
            const t = souhrnProHrace(davkyProHrace(h, zeme, cast));
            if (t) out[normalizeText(h.jmeno)] = t;
        });
        return out;
    }

    function poradiSpotreby(data) {
        const vsechny = [];
        ((data && data.sekce) || []).forEach(sek => {
            sek.radky.forEach(r => {
                vsechny.push({ r: r, sek: sek,
                               kat: r.kat || katRadku(sek.nazev, r.prio, "") });
            });
        });
        const vaha = kat => {
            const i = KAT_PEVNE.indexOf(kat);
            if (i > -1) return i;
            if (kat === KAT_ZAKOUZLENO) return 999;
            return 500;
        };

        return vsechny
            .map((x, i) => ({ x: x, i: i }))
            .sort((a, b) => (vaha(a.x.kat) - vaha(b.x.kat))
                         || ((b.x.r.prio ? 1 : 0) - (a.x.r.prio ? 1 : 0))
                         || (a.i - b.i))
            .map(o => o.x);
    }

    function seslaniProRadek(mapa, idZeme, r) {
        const nazvy = variantyRadku(r);
        for (let i = 0; i < nazvy.length; i++) {
            const seznam = mapa[idZeme + "|" + nazvy[i]];
            if (!seznam || !seznam.length) continue;
            const k = (nazvy[i] === r.kouzlo.nazev)
                ? r.kouzlo : window.DarkElfUtils.Spells.byName(nazvy[i]);
            return { nazev: nazvy[i], typ: (k && k.typ) || r.kouzlo.typ, seznam: seznam };
        }
        return { nazev: r.kouzlo.nazev, typ: r.kouzlo.typ, seznam: [] };
    }

    function prideleniSeslani(data, cast, idx) {
        const seslani = seslaniPodleZeme(cast);

        const zbyva = {};
        Object.keys(seslani).forEach(k => {
            zbyva[k] = seslani[k].slice().sort((a, b) => b.sila - a.sila);
        });
        const poradi = poradiSpotreby(data).map((p, i) => Object.assign({ i: i }, p));
        const vaha = p => (p.kat === KAT_ZAKOUZLENO) ? 0 : (p.kat === KAT_JISTOTA) ? 1 : 2;
        const out = [];
        poradi.slice().sort((a, b) => (vaha(a) - vaha(b)) || (a.i - b.i)).forEach(p => {
            const r = p.r;
            r.zeme.forEach(jmeno => {
                const z = idx[normalizeText(jmeno)];
                if (!z) return;
                const varianta = seslaniProRadek(zbyva, z.id, r);

                const potreba = (r.hotovo || 0) + (r.nasobek || 1);
                out.push({ i: p.i, kat: p.kat, radek: r, sekce: p.sek, zeme: jmeno, id: z.id,
                           kouzlo: varianta.nazev, typ: varianta.typ, potreba: potreba,
                           vzato: varianta.seznam.splice(0, potreba) });
            });
        });
        out.sort((a, b) => a.i - b.i);
        return { prideleno: out, zbyva: zbyva };
    }

    function jizZakouzlenoVPlanu(data, cast, idx) {
        const nalezy = [];
        prideleniSeslani(data, cast, idx).prideleno.forEach(p => {
            if (p.radek.kat === KAT_ZAKOUZLENO || !p.vzato.length) return;

            const pozadavek = (pozadavekZeme(p.radek, p.zeme) || { min: 0 }).min;
            const proslo = p.vzato.filter(k => projdeObranou(k.sila, pozadavek, p.typ));

            const nej = p.vzato.reduce((a, b) => (b.sila > a.sila ? b : a));
            nalezy.push({ zeme: p.zeme, id: p.id, kouzlo: p.kouzlo,
                          kouzlic: nej.kouzlic, sila: nej.sila,
                          pocet: proslo.length, potreba: p.potreba,
                          radek: p.radek, sekce: p.sekce });
        });
        return nalezy;
    }

    function optionKouzla(sel, nazev) {
        const norm = window.DarkElfUtils.Spells.norm.bind(window.DarkElfUtils.Spells);
        const cil = norm(nazev);
        for (let i = 0; i < sel.options.length; i++) {
            const holy = String(sel.options[i].text || "").replace(/\s*\(\d+\)\s*$/, "");
            if (norm(holy) === cil) return sel.options[i];
        }
        return null;
    }

    function cenaZRoletky(nazev) {
        const sel = document.getElementById("K1");
        if (!sel) return null;
        const opt = optionKouzla(sel, nazev);
        return opt ? cenaZOption(opt) : null;
    }

    function cenaZOption(opt) {
        const m = String(opt && opt.text || "").match(/\((\d+)\)\s*$/);
        return m ? parseInt(m[1], 10) : null;
    }

    function aktualniMana() {
        try {
            for (let i = 0; i < window.parent.frames.length; i++) {
                try {
                    const el = window.parent.frames[i].document.getElementById("i2");
                    if (el) {
                        const n = parseInt(String(el.textContent).replace(/[^\d-]/g, ""), 10);
                        if (!isNaN(n)) return n;
                    }
                } catch (e) {}
            }
        } catch (e) {}
        return null;
    }

    function nalozZeme(jmena, idx) {
        const ta = document.getElementById("textAreaMagic");
        if (!ta) return null;
        const text = (jmena || []).join(",");

        ta.value = text;
        ta.textContent = text;
        ["input", "keyup", "change"].forEach(ev => ta.dispatchEvent(new Event(ev, { bubbles: true })));
        return { pocet: (jmena || []).length, mapa: zvyrazniNaMape(jmena, idx) };
    }

    function zvyrazniNaMape(jmena, idx) {
        if (!idx) return null;
        const lands = [], chybi = [];
        (jmena || []).forEach(j => {
            const z = idx[normalizeText(j)];
            if (z && z.id != null) lands.push([String(z.id), z.zeme || j]);
            else chybi.push(j);
        });
        saveToStorageAndRefresh({ lands: lands });
        return { zeme: lands.map(l => l[1]), chybi: chybi };
    }

    function pripravKouzleni(r, idx) {
        const ta = document.getElementById("textAreaMagic");
        const sely = [];
        for (let i = 1; i <= 5; i++) {
            const el = document.getElementById("K" + i);
            if (el) sely.push(el);
        }
        if (!ta || !sely.length) return null;

        const opt = optionKouzla(sely[0], r.kouzlo.nazev);
        if (!opt) return { chyba: "kouzlo „" + r.kouzlo.nazev + "\" v roletce není (umí ho jiná rasa?)" };

        const kolik = Math.min(r.nasobek, sely.length);
        sely.forEach((sel, i) => {
            sel.value = (i < kolik) ? opt.value : "0";
            sel.dispatchEvent(new Event("change", { bubbles: true }));
        });

        nalozZeme(r.zeme, idx);

        const zaKus = cenaZOption(opt);
        const cena = (zaKus == null) ? null : zaKus * r.zeme.length * kolik;
        const mana = aktualniMana();
        return { cena: cena, zaKus: zaKus, kolik: kolik, mana: mana,
                 zbude: (cena != null && mana != null) ? (mana - cena) : null };
    }

    function nactiRozhodnuti() {
        try {
            const u = JSON.parse(localStorage.getItem(odecLigaKlic("jmena")));
            if (!u || u.datum !== dnesniDatum()) return {};
            return u.klice || {};
        } catch (e) { return {}; }
    }
    function ulozRozhodnuti(r) {
        try {
            localStorage.setItem(odecLigaKlic("jmena"),
                JSON.stringify({ datum: dnesniDatum(), klice: r }));
        } catch (e) {}
    }

    function nactiRozhodnutiOs() {
        try {
            const u = JSON.parse(localStorage.getItem(odecLigaKlic("osy")));
            if (!u || u.datum !== dnesniDatum()) return {};
            return u.klice || {};
        } catch (e) { return {}; }
    }
    function ulozRozhodnutiOs(r) {
        try {
            localStorage.setItem(odecLigaKlic("osy"),
                JSON.stringify({ datum: dnesniDatum(), klice: r }));
        } catch (e) {}
    }

    function nactiHlidani() {
        try {
            const u = JSON.parse(localStorage.getItem(odecLigaKlic("ml_hlidat")));
            if (!u || u.datum !== dnesniDatum()) return {};
            return u.volby || {};
        } catch (e) { return {}; }
    }

    function klicOsy(n) {
        return n.id + "|" + n.kouzlo + "|" + n.osa;
    }

    function nactiNaHraceSbaleno() {
        try { return localStorage.getItem(odecLigaKlic("nahrace")) === "1"; }
        catch (e) { return false; }
    }

    function nactiSoupiskuVolbu() {
        try {
            const u = JSON.parse(localStorage.getItem(odecLigaKlic("soupiska")));
            return (Array.isArray(u) ? u : [u]).filter(a => a && a.id);
        } catch (e) { return []; }
    }
    function ulozSoupiskuVolbu(v) {
        try {
            if (v && v.length) localStorage.setItem(odecLigaKlic("soupiska"), JSON.stringify(v));
            else localStorage.removeItem(odecLigaKlic("soupiska"));
        } catch (e) { }
    }

    const OKNO_ID = "ml_nalezy_okno";

    const OKNO_ZNOVU_KLIC = "de_ml_okno_znovu";

    const ROLETKA_STYL = "background:#3a0f0a;color:#ffcc66;";

    function vsechnyRamy() {
        const out = [window];
        try {
            const ramy = (window.parent && window.parent.frames) ? window.parent.frames : [];
            for (let i = 0; i < ramy.length; i++) {
                try {
                    if (ramy[i] && ramy[i].document && out.indexOf(ramy[i]) === -1) out.push(ramy[i]);
                } catch (e) { }
            }
        } catch (e) { }
        return out;
    }

    function ramProOkno() {
        let nej = window, nejPlocha = 0;
        vsechnyRamy().forEach(w => {
            try {
                if (!w.document || !w.document.body) return;
                const plocha = (w.innerWidth || 0) * (w.innerHeight || 0);
                if (plocha > nejPlocha) { nej = w; nejPlocha = plocha; }
            } catch (e) { }
        });
        return nej;
    }

    function mobilniHra() {
        try { return window.top.__deMobilniHra || null; } catch (e) { return null; }
    }
    function uhniMagii(je) {
        const m = mobilniHra();
        if (m && m.schovejOkno) m.schovejOkno(je);
    }

    function dosadKouzlo(radek, zkratka) {
        const c = radek.indexOf(":");
        if (c < 0) return zkratka + ": " + radek.trim();
        const casti = radek.slice(0, c).split(/\+(?=\s*\p{L})/u);
        for (let i = 0; i < casti.length; i++) {
            const m = casti[i].match(/^(\s*!?\s*(?:\d+\s*[×x]\s*)?)(.*?)((?:[\s_]+(?:mo\s*-?\s*\d|sk\s*(?:max|\d)|(?:neu|ent)(?![\p{L}]))|\s*[("„“”]).*|\s*)$/iu);
            if (!m || !/\p{L}/u.test(m[2]) || window.DarkElfUtils.Spells.byName(m[2])) continue;
            casti[i] = m[1] + zkratka + m[3];
            return casti.join("+") + radek.slice(c);
        }
        return radek.slice(0, c).trim() ? radek : zkratka + radek.slice(c);
    }

    function zavriOkno() {
        vsechnyRamy().forEach(w => {
            try {
                const el = w.document.getElementById(OKNO_ID);
                if (el && el.parentNode) el.parentNode.removeChild(el);
            } catch (e) { }
        });
    }

    function najdiOkno() {
        let out = null;
        vsechnyRamy().forEach(w => {
            try {
                const el = w.document.getElementById(OKNO_ID);
                if (el && !out) out = el;
            } catch (e) { }
        });
        return out;
    }

    function glyfAkce(doc, znak, barva, titulek, naKlik, akce) {
        const a = doc.createElement(naKlik ? "a" : "span");
        a.style.cssText = "display:inline-block;width:14px;flex:0 0 14px;text-align:center;"
            + "font-size:12px;line-height:1;text-decoration:none;color:" + (barva || "#888") + ";"
            + (naKlik ? "cursor:pointer;" : "");
        a.textContent = naKlik ? znak : "";
        if (naKlik) {
            a.href = "#";
            a.title = titulek || "";
            if (akce) a.setAttribute("data-akce", akce);
            a.onclick = (ev) => { ev.preventDefault(); ev.stopPropagation(); naKlik(); };
        }
        return a;
    }

    const TITULEK_IGNOR = "Ignorovat do půlnoci — řádek se schová dolů do „Ignorováno“ "
        + "a přestane se počítat. Když se situace změní (jiná MO, jiná síla), ozve se znovu.";

    let ignorRozbaleno = false;

    function otevriOkno(nalezy, vstupEl, otazky, sluzby, sekce) {
        nalezy = nalezy || [];
        otazky = otazky || [];
        sluzby = sluzby || {};
        sekce = (sekce || []).filter(s => s && s.kresli);

        let scrollBylo = 0;
        try { const stary = najdiOkno(); if (stary) scrollBylo = stary.scrollTop || 0; } catch (e) { }

        zavriOkno();
        if (!nalezy.length && !otazky.length && !sekce.length) { uhniMagii(false); return; }

        const ram = ramProOkno();
        const doc = ram.document;
        const mobil = !!mobilniHra();
        const sirkaRamu = ram.innerWidth || 700;
        const sirka = Math.max(240, Math.min(640, sirkaRamu - 24));
        const leva = Math.max(8, Math.round((sirkaRamu - sirka) / 2));
        const maxVyska = Math.max(120, Math.round((ram.innerHeight || 400) * 0.7));

        const okno = doc.createElement("div");
        okno.id = OKNO_ID;
        const hostStyl = {
            "position": "fixed", "left": leva + "px", "top": "14px",
            "width": sirka + "px", "height": "auto", "max-height": maxVyska + "px",
            "overflow": "auto", "box-sizing": "border-box", "display": "block",
            "margin": "0", "padding": "8px 10px", "float": "none",
            "z-index": "2147483000", "background": "#1a1208",
            "border": "1px solid #553311", "border-radius": "3px",
            "font-family": "Arial, sans-serif", "font-size": mobil ? "14px" : "12px", "color": "#ddd",

            "-webkit-text-size-adjust": "none", "text-size-adjust": "none",
            "box-shadow": "0 4px 14px rgba(0,0,0,0.6)"
        };
        Object.keys(hostStyl).forEach(k => okno.style.setProperty(k, hostStyl[k], "important"));

        let koren = okno;
        try { koren = okno.attachShadow({ mode: "open" }); } catch (e) { koren = okno; }

        const zaklad = "position:static;float:none;width:auto;height:auto;box-sizing:border-box;";

        if (koren !== okno) {
            const styl = doc.createElement("style");

            styl.textContent = ":host{all:initial;} div,span,a,b{" + zaklad + "}"
                + "input,button{" + zaklad + "font-family:Arial,sans-serif;font-size:11px;}"
                + "button{background:#332211;color:#ddd;border:1px solid #553311;"
                + "border-radius:2px;padding:3px 10px;cursor:pointer;}"
                + "input[type=text]{background:#241a0c;color:#ddd;border:1px solid #553311;}"

                + (mobil ? "a[data-akce=ignor],a[data-akce=zapis-ok],a[data-akce=ignor-vrat]{width:32px!important;"
                    + "flex:0 0 32px!important;font-size:18px!important;line-height:32px!important;}"
                    + "a[data-akce=zavrit]{width:36px!important;right:0!important;top:0!important;text-align:center;"
                    + "font-size:18px!important;line-height:32px!important;}"
                    + "input[type=text],button,select{font-size:14px!important;min-height:32px;}" : "");
            koren.appendChild(styl);
        }

        const krizek = doc.createElement("a");
        krizek.href = "#";
        krizek.textContent = "✕";
        krizek.setAttribute("data-akce", "zavrit");
        krizek.style.cssText = zaklad + "position:absolute;right:8px;top:6px;width:14px;"
            + "color:#996655;text-decoration:none;font-size:13px;cursor:pointer;";
        krizek.onclick = (e) => { e.preventDefault(); zavriOkno(); uhniMagii(false); };
        koren.appendChild(krizek);

        const hlava = doc.createElement("div");
        hlava.style.cssText = zaklad + "color:#cc9944;font-weight:bold;margin-bottom:3px;padding-right:18px;";

        const kVyreseni = otazky.length + nalezy.length;
        hlava.textContent = "Magic list" + (kVyreseni ? (" — " + kVyreseni + " k vyřešení") : "");
        koren.appendChild(hlava);

        const nadpisSekce = (text, barva, oddelit) => {
            const d = doc.createElement("div");
            d.style.cssText = zaklad + "color:" + barva + ";font-weight:bold;"
                + (oddelit ? "margin-top:10px;padding-top:6px;border-top:1px solid #553311;" : "");
            d.textContent = text;
            koren.appendChild(d);
        };

        const napovedaSekce = (text) => {
            const d = doc.createElement("div");
            d.style.cssText = zaklad + "color:#888;margin-bottom:6px;padding-right:18px;";
            d.textContent = text;
            koren.appendChild(d);
        };

        const radekListu = (n) => {
            const r = doc.createElement("div");
            r.style.cssText = zaklad + "margin:3px 0;padding:2px 6px;cursor:pointer;line-height:1.45;"
                + "border-left:2px solid #553311;overflow-wrap:break-word;color:#ddd;";
            r.title = "Označit v poli s ML";

            const cislo = doc.createElement("span");
            cislo.style.cssText = zaklad + "display:inline;color:#777;margin-right:6px;";
            cislo.textContent = n.radek ? ("ř. " + n.radek) : "?";
            r.appendChild(cislo);

            if (n.osaNalez && n.osaNalez.id != null) {
                r.appendChild(odkazNaMapu(n.osaNalez.id, doc));
            }

            r.appendChild(doc.createTextNode(n.textRadku.slice(0, n.odVRadku)));
            const zvyr = doc.createElement("span");
            zvyr.style.cssText = zaklad + "display:inline;color:#ff8866;font-weight:bold;";
            zvyr.textContent = n.textRadku.slice(n.odVRadku, n.doVRadku);
            r.appendChild(zvyr);
            r.appendChild(doc.createTextNode(n.textRadku.slice(n.doVRadku)));

            const jdeOpravit = !!(n.navrh && sluzby.opravZem);
            const duvod = doc.createElement(jdeOpravit ? "a" : "span");
            duvod.style.cssText = zaklad + "display:inline;margin-left:8px;white-space:nowrap;"
                + (jdeOpravit
                    ? "color:#cc9944;text-decoration:underline dotted;cursor:pointer;"
                    : "color:#996655;");
            duvod.textContent = "— " + n.popis;
            if (jdeOpravit) {
                duvod.href = "#";
                duvod.title = "Doplnit čárku a přechroustat znovu";
                duvod.onclick = (ev) => {
                    ev.preventDefault();
                    ev.stopPropagation();
                    sluzby.opravZem(n);
                };
            }
            r.appendChild(duvod);

            r.onclick = () => {
                if (mobil) return;
                try {
                    vstupEl.focus();
                    vstupEl.setSelectionRange(n.od, (n.do > n.od) ? n.do : n.od);

                    const radku = Math.max(1, vstupEl.value.split("\n").length);
                    const vyska = vstupEl.scrollHeight / radku;
                    vstupEl.scrollTop = Math.max(0, (n.radek - 2) * vyska);
                } catch (e) { }
                r.style.background = "#2a1c0c";
            };

            if (sluzby.ignoruj && n.ignorDruh) {
                const obsah = doc.createElement("span");
                obsah.style.cssText = zaklad + "display:block;flex:1 1 auto;min-width:0;";
                while (r.firstChild) obsah.appendChild(r.firstChild);
                r.appendChild(obsah);
                r.style.display = "flex";
                r.style.alignItems = "baseline";
                r.style.gap = "4px";
                r.appendChild(jdeOpravit
                    ? glyfAkce(doc, "✓", "#99cc88", "Doplnit čárku a přechroustat znovu",
                               () => sluzby.opravZem(n), "zapis-ok")
                    : glyfAkce(doc, "", "", "", null));
                r.appendChild(glyfAkce(doc, "✗", "#cc7766", TITULEK_IGNOR,
                                       () => sluzby.ignoruj(n.ignorDruh, n), "ignor"));
            }
            return r;
        };

        const ovladaniRadku = (n) => {
            const d = doc.createElement("div");
            d.style.cssText = zaklad + "display:flex;flex-wrap:wrap;gap:4px;margin:0 0 6px 8px;";
            const pole = doc.createElement("input");
            pole.type = "text";
            pole.value = n.textRadku.trim();
            pole.title = "Řádek listu. Enter nebo Uložit ho zapíše a list se přečte znovu.";
            pole.setAttribute("data-akce", "radek-text");
            pole.style.cssText = "flex:1 1 100%;min-width:0;padding:3px 5px;";
            const uloz = () => {
                if (!sluzby.prepisRadek(n, pole.value)) pole.style.borderColor = "#ff5050";
            };

            pole.onkeydown = (ev) => { ev.stopPropagation(); if (ev.key === "Enter") { ev.preventDefault(); uloz(); } };
            d.appendChild(pole);
            if (n.druh === "radek" && sluzby.roletkaKouzel) {
                const sel = sluzby.roletkaKouzel();
                sel.setAttribute("data-akce", "radek-kouzlo");

                let pred = null, po = null;
                sel.onchange = () => {
                    if (!sel.value) return;
                    if (pole.value !== po) pred = pole.value;
                    pole.value = po = dosadKouzlo(pred, window.DarkElfUtils.Spells.zkratka(sel.value));
                };
                d.appendChild(sel);
            }
            const b = doc.createElement("button");
            b.textContent = "Uložit";
            b.setAttribute("data-akce", "radek-uloz");
            b.onclick = (ev) => { ev.preventDefault(); uloz(); };
            d.appendChild(b);
            return d;
        };

        const ovladaniOsy = (n) => {
            const S = window.DarkElfUtils.Spells;
            const o = n.osaNalez;
            const d = doc.createElement("div");
            d.style.cssText = zaklad + "margin:0 0 7px 8px;padding-left:6px;color:#ddd;";

            const uvod = doc.createElement("span");
            uvod.style.cssText = zaklad + "display:inline;color:#888;margin-right:6px;";
            uvod.textContent = "Na " + o.zeme + " chci:";
            d.appendChild(uvod);

            const zkrList = S.zkratka(o.kouzlo);
            const kolik = Math.abs(o.zbyva);
            const nyni = (o.radek && o.radek.nasobek) || 1;

            const volba = (barva, kladny, farba) => {
                const jeVListu = ((o.pozadovano > 0) === kladny);

                if (jeVListu && o.vysledek === "nic") {
                    const sp = doc.createElement("span");
                    sp.style.cssText = zaklad + "display:inline;color:#888;";
                    sp.textContent = barva + " " + o.osa + " — nepomůže, letí " + kroku(o.dolu || 2) + " dolů";
                    sp.title = "Hra vyhodnotí žlutá kouzla před červenými a škála se nasytí na +1. "
                        + "Víc " + zkrList + " proto nepřidá nic.";
                    return sp;
                }

                const a = doc.createElement("a");
                a.href = "#";
                a.style.cssText = zaklad + "display:inline;text-decoration:none;color:" + farba + ";";
                const vListuText = (o.vysledek === "neutral")
                    ? ("1× " + zkrList + ", vyjde neutrál")
                    : (kolik + "× " + zkrList + (kolik <= nyni ? " (stačí, jak je psáno)" : ""));
                a.textContent = barva + " " + o.osa + " — "
                    + (jeVListu ? vListuText : (zkrList + " z listu smazat"));
                a.title = jeVListu
                    ? ((o.vysledek === "neutral")
                        ? ("Žlutá se vyhodnotí dřív a " + o.zdroje.join(", ") + " ji zruší — výsledek je neutrál. Víc "
                           + zkrList + " nepomůže.")
                        : (kolik > nyni
                            ? ("Násobek se zvedne na " + kolik + ", aby to překonalo " + o.zdroje.join(", "))
                            : ("Násobek z listu na to stačí — nic se nemění.")))
                    : ("Zem se vyjme z řádku — správně je to, co letí (" + o.zdroje.join(", ") + ")");
                a.onclick = (ev) => {
                    ev.preventDefault();
                    ev.stopPropagation();
                    if (jeVListu) { if (sluzby.zvysNasobek) sluzby.zvysNasobek(n); }
                    else if (sluzby.smazZem) sluzby.smazZem(n);
                };
                return a;
            };

            d.appendChild(volba("žlutou", true, "#ffcc66"));
            const nebo = doc.createElement("span");
            nebo.style.cssText = zaklad + "display:inline;color:#888;margin:0 6px;";
            nebo.textContent = "nebo";
            d.appendChild(nebo);
            d.appendChild(volba("červenou", false, "#ff8866"));
            return d;
        };

        const ovladaniSporuVListu = (n) => {
            const o = n.osaNalez;
            const radky = (o && o.zdrojeRadky) || [];
            if (radky.length < 2 || !sluzby.smazZemZRadku) return null;

            const d = doc.createElement("div");
            d.style.cssText = zaklad + "margin:0 0 7px 8px;padding-left:6px;color:#ddd;";

            const uvod = doc.createElement("span");
            uvod.style.cssText = zaklad + "display:inline;color:#888;margin-right:6px;";
            uvod.textContent = "Omyl je:";
            d.appendChild(uvod);

            const zkratky = radky.map(x => x.zkr);
            const dvojznacne = zkratky.some((z, i) => zkratky.indexOf(z) !== i);

            radky.forEach((x, i) => {
                if (i) {
                    const nebo = doc.createElement("span");
                    nebo.style.cssText = zaklad + "display:inline;color:#888;margin:0 6px;";
                    nebo.textContent = "nebo";
                    d.appendChild(nebo);
                }
                const a = doc.createElement("a");
                a.href = "#";
                a.style.cssText = zaklad + "display:inline;text-decoration:none;color:#ff8866;";
                a.textContent = "smazat " + (dvojznacne ? x.stitek : x.zkr);
                a.title = "Vyjme " + o.zeme + " z řádku „" + x.stitek + "“.\n"
                    + "Projeví se to i v kopírovaném listu, takže ten požadavek "
                    + "zmizí i ostatním.";
                a.setAttribute("data-akce", "spor-smazat");
                a.onclick = (ev) => {
                    ev.preventDefault();
                    ev.stopPropagation();
                    sluzby.smazZemZRadku(o.zeme, x.radek, x.sekce);
                };
                d.appendChild(a);
            });
            return d;
        };

        const ovladaniOtazky = (o) => {
            const d = doc.createElement("div");
            d.style.cssText = zaklad + "margin:0 0 7px 8px;padding-left:6px;color:#ddd;";

            const jm = doc.createElement("span");
            jm.style.cssText = zaklad + "display:inline;color:#ffcc66;margin-right:6px;";
            jm.textContent = "„" + o.text + "“";
            d.appendChild(jm);

            const kandidati = o.kandidati || [];
            const nabidka = kandidati.concat(
                (sluzby.hraci || []).filter(h => kandidati.indexOf(h) === -1));

            if (nabidka.length) {
                const vyber = doc.createElement("select");
                vyber.style.cssText = zaklad + "display:inline;font-size:11px;max-width:160px;"
                    + "border:1px solid #553311;" + ROLETKA_STYL;
                const prazdna = doc.createElement("option");
                prazdna.value = "";
                prazdna.textContent = "— je to hráč: vyber —";
                prazdna.style.cssText = ROLETKA_STYL + "color:#cc9944;";
                vyber.appendChild(prazdna);

                nabidka.forEach(h => {
                    const op = doc.createElement("option");
                    op.value = h; op.textContent = h;
                    op.style.cssText = ROLETKA_STYL;
                    vyber.appendChild(op);
                });
                vyber.onchange = () => {
                    if (vyber.value && sluzby.naHrace) sluzby.naHrace(o.klic, vyber.value);
                };
                d.appendChild(vyber);
            } else {
                const jeHrac = doc.createElement("a");
                jeHrac.href = "#";
                jeHrac.textContent = "je to hráč";
                jeHrac.style.cssText = zaklad + "display:inline;color:#cc9944;text-decoration:none;";
                jeHrac.onclick = (ev) => {
                    ev.preventDefault();
                    if (sluzby.naHrace) sluzby.naHrace(o.klic, "");
                };
                d.appendChild(jeHrac);
            }

            const nebo = doc.createElement("span");
            nebo.style.cssText = zaklad + "display:inline;color:#888;margin:0 6px;";
            nebo.textContent = "nebo";
            d.appendChild(nebo);

            const pozn = doc.createElement("a");
            pozn.href = "#";
            pozn.textContent = "je to poznámka";
            pozn.style.cssText = zaklad + "display:inline;color:#cc9944;text-decoration:none;";
            pozn.onclick = (ev) => {
                ev.preventDefault();
                if (sluzby.naPoznamku) sluzby.naPoznamku(o.klic);
            };
            d.appendChild(pozn);
            return d;
        };

        if (otazky.length) {
            nadpisSekce("❓ Potřebuju rozhodnout (" + otazky.length + ")", "#ffcc66", false);
            napovedaSekce("Jméno hráče se z listu zahazuje, poznámka u řádku zůstane. "
                          + "Odpověď si pamatuju.");
            otazky.forEach(o => {
                koren.appendChild(radekListu(o));
                koren.appendChild(ovladaniOtazky(o));
            });

            if (sluzby.zapomen) {
                const zapomen = doc.createElement("a");
                zapomen.href = "#";
                zapomen.textContent = "zapomenout uložená rozhodnutí";
                zapomen.style.cssText = zaklad + "display:inline-block;color:#996655;"
                    + "text-decoration:none;font-size:10px;";
                zapomen.onclick = (ev) => { ev.preventDefault(); sluzby.zapomen(); };
                koren.appendChild(zapomen);
            }
        }

        if (nalezy.length) {
            nadpisSekce("✎ Tohle jsem nepobral (" + nalezy.length + ")", "#cc9944", otazky.length > 0);
            const jdePrepsat = (n) => !!(n && n.opravitRadek && n.radek && sluzby.prepisRadek);
            napovedaSekce(nalezy.some(jdePrepsat) ? ("Oprav řádek tady a dej Uložit."
                    + (mobil ? "" : " Klik na nález ho označí i v poli s ML."))
                : (mobil ? "" : "Klik na nález ho označí v poli s ML."));
            nalezy.forEach((n, i) => {
                koren.appendChild(radekListu(n));

                const dalsi = nalezy[i + 1];
                if (jdePrepsat(n) && !(jdePrepsat(dalsi) && dalsi.radek === n.radek)) koren.appendChild(ovladaniRadku(n));

                if (n.druh === "osa" && n.osaNalez) koren.appendChild(ovladaniOsy(n));
                if (n.druh === "osaList") {
                    const ov = ovladaniSporuVListu(n);
                    if (ov) koren.appendChild(ov);
                }
            });
        }

        sekce.forEach((sek, i) => {
            nadpisSekce(sek.nadpis, sek.barva || "#cc9944",
                        i > 0 || otazky.length > 0 || nalezy.length > 0);
            if (sek.napoveda) napovedaSekce(sek.napoveda);
            const host = doc.createElement("div");
            host.style.cssText = zaklad + "color:#ddd;line-height:1.35;";
            try { sek.kresli(host); } catch (e) { host.textContent = "nepovedlo se vykreslit"; }
            koren.appendChild(host);
        });

        const ignorovane = sluzby.ignorovane || [];
        if (ignorovane.length) {
            const hl = doc.createElement("a");
            hl.href = "#";
            hl.setAttribute("data-akce", "ignor-sbal");
            hl.style.cssText = zaklad + "display:block;margin-top:10px;padding-top:6px;"
                + "border-top:1px solid #553311;color:#888;text-decoration:none;cursor:pointer;";
            hl.textContent = (ignorRozbaleno ? "▾ " : "▸ ") + "Ignorováno do půlnoci ("
                + ignorovane.length + ")";
            hl.onclick = (ev) => {
                ev.preventDefault();
                ignorRozbaleno = !ignorRozbaleno;
                if (sluzby.prekresli) sluzby.prekresli();
            };
            koren.appendChild(hl);
            if (ignorRozbaleno) {
                ignorovane.forEach(x => {
                    const r = doc.createElement("div");
                    r.style.cssText = zaklad + "display:flex;align-items:baseline;gap:4px;"
                        + "margin:1px 0 1px 8px;color:#888;";
                    const t = doc.createElement("span");
                    t.style.cssText = zaklad + "display:block;flex:1 1 auto;min-width:0;";
                    t.textContent = x.popis;
                    r.appendChild(t);
                    r.appendChild(glyfAkce(doc, "↩", "#cc9944",
                        "Vrátit mezi nálezy — zase se bude počítat a hlásit.",
                        () => sluzby.vratIgnor(x.klic), "ignor-vrat"));
                    koren.appendChild(r);
                });
            }
        }

        doc.body.appendChild(okno);
        try { okno.scrollTop = scrollBylo; } catch (e) { }
    }

    function addPrehledML() {
        const box = document.getElementById("odec_box");
        if (!box || document.getElementById("ml_telo")) return;

        const hlavicka = document.createElement("a");
        hlavicka.href = "#";
        hlavicka.style.cssText = "display:block;color:#cc9944;text-decoration:none;padding:2px 0;";
        hlavicka.textContent = "▸ Přehled magic listu";

        const telo = document.createElement("div");
        telo.id = "ml_telo";
        telo.style.display = "none";

        const poleStyl = "width:94%;font-family:Arial;font-size:11px;color:yellow;margin:2px 0;";

        const vstup = document.createElement("textarea");
        vstup.id = "ml_vstup";
        vstup.className = "edit_big";
        vstup.rows = 5;
        vstup.style.cssText = poleStyl;
        vstup.title = "Vlep sem celý magic list, jak ho máte.";

        const tlacitko = document.createElement("button");
        tlacitko.className = "butt_sml";
        tlacitko.textContent = "Přechroustat";
        tlacitko.style.cssText = "margin:6px 0 4px 0;padding:3px 14px;cursor:pointer;";

        const obnovit = document.createElement("button");
        obnovit.className = "butt_sml";
        obnovit.textContent = "⟳";
        obnovit.title = "Načíst znovu alianční kouzla a přesunout, co mezitím někdo zakouzlil";
        obnovit.style.cssText = "margin:6px 0 4px 4px;padding:3px 8px;cursor:pointer;";

        const smazat = document.createElement("button");
        smazat.className = "butt_sml";
        smazat.textContent = "✕";
        smazat.title = "Smazat načtený ML a začít nanovo";
        smazat.style.cssText = "margin:6px 0 4px 4px;padding:3px 8px;cursor:pointer;";

        const rozbalovaci = (id, titulek) => {
            const radek = document.createElement("div");
            radek.style.cssText = "font-size:11px;color:#aa88dd;margin:0 0 4px 0;";
            const nadpis = document.createElement("a");
            nadpis.href = "#";
            nadpis.title = titulek;
            nadpis.style.cssText = "color:#aa88dd;text-decoration:none;cursor:pointer;";
            const seznam = document.createElement("div");
            seznam.id = id;
            seznam.style.cssText = "display:none;margin:2px auto;padding:3px 4px;max-width:210px;max-height:150px;overflow-y:auto;"
                + "text-align:left;border:1px solid #553311;";
            const info = document.createElement("div");
            info.id = id + "_info";
            info.style.cssText = "color:#888;display:none;";
            radek.appendChild(nadpis);
            radek.appendChild(seznam);
            radek.appendChild(info);
            return { radek: radek, nadpis: nadpis, seznam: seznam, info: info, otevreny: () => seznam.style.display !== "none" };
        };
        const zaskrtavatko = (kam, data, hodnota, zapnuto, text, barva, naZmenu) => {
            const l = document.createElement("label");
            l.style.cssText = "display:block;margin:1px 0;cursor:pointer;color:" + barva + ";";
            const c = document.createElement("input");
            c.type = "checkbox";
            c.checked = zapnuto;
            c.setAttribute(data, hodnota);
            c.style.cssText = "margin:0 4px 0 0;vertical-align:middle;";
            c.onchange = () => naZmenu(c.checked);
            l.appendChild(c);
            l.appendChild(document.createTextNode(text));
            kam.appendChild(l);
        };

        const soupiska = rozbalovaci("ml_soupiska", "Hráči zaškrtnutých aliancí se při Přechroustat doplní do listu "
            + "(jméno - počet zemí - // -), jako to dělá tlačítko na stránce Aliance.");
        const soupiskaRadek = soupiska.radek, soupiskaInfo = soupiska.info;

        const mirBox = rozbalovaci("ml_miry", "Cizí hráči, se kterými má přihlášený účet společnou hranici. Zaškrtni ty, se kterými má domluvený mír, další se přidá dole. "
            + "Každý účet má vlastní seznam. "
            + "Země zaškrtnutých se nenaloží k červenému kouzlu a na mapě se nepočítají jako nepřítel.");

        const vystup = document.createElement("div");
        vystup.id = "ml_vystup";
        vystup.style.cssText = "font-size:11px;color:#ccc;max-width:100%;overflow-wrap:break-word;";

        const kopirovat = document.createElement("button");
        kopirovat.className = "butt_sml";
        kopirovat.textContent = "Kopírovat zpět do ML";
        kopirovat.style.cssText = "margin:4px 0;padding:3px 10px;cursor:pointer;display:none;";

        const zpetnyText = document.createElement("textarea");
        zpetnyText.id = "ml_zpet";
        zpetnyText.className = "edit_big";
        zpetnyText.rows = 4;
        zpetnyText.style.cssText = "width:94%;font-family:Arial;font-size:11px;color:#9c9;margin:2px 0;display:none;";
        zpetnyText.title = "Uklizený magic list ve zkratkách — pošli zpátky do společného.";

        const stavKouzleni = document.createElement("div");
        stavKouzleni.id = "ml_kouzleni";
        stavKouzleni.style.cssText = "font-size:11px;margin:3px 0;padding:3px;display:none;"
            + "border-left:3px solid #cc9944;background:rgba(204,153,68,0.08);";

        telo.appendChild(vstup);
        telo.appendChild(tlacitko);
        telo.appendChild(obnovit);
        telo.appendChild(smazat);
        telo.appendChild(soupiskaRadek);
        telo.appendChild(mirBox.radek);
        telo.appendChild(vystup);
        telo.appendChild(zpetnyText);
        telo.appendChild(kopirovat);
        box.appendChild(hlavicka);
        box.appendChild(telo);

        vstup.addEventListener("paste", (e) => {
            if (!stav.poleAuto || vstup.value !== stav.poleAuto) return;
            let t = "";
            try { t = e.clipboardData.getData("text"); } catch (er) { }
            if (/\n/.test(t.trim())) vstup.select();
        });
        try {
            if (nactiHotovy()) { telo.style.display = "block"; hlavicka.textContent = "▾ Přehled magic listu"; }
        } catch (e) {}

        hlavicka.onclick = (e) => {
            e.preventDefault();
            const skryto = telo.style.display === "none";
            telo.style.display = skryto ? "block" : "none";
            hlavicka.textContent = (skryto ? "▾" : "▸") + " Přehled magic listu";
            if (skryto) { obnovUlozene(); obnovSoupiskuVolby(); obnovMiry(); }
        };

        kopirovat.onclick = (e) => {
            e.preventDefault();
            zpetnyText.select();
            let ok = false;
            try { ok = document.execCommand("copy"); } catch (er) {}
            if (!ok && navigator.clipboard) {
                navigator.clipboard.writeText(zpetnyText.value).then(
                    () => { kopirovat.textContent = "Zkopírováno ✓"; },
                    () => { kopirovat.textContent = "Nešlo — zkopíruj ručně"; }
                );
                return;
            }
            kopirovat.textContent = ok ? "Zkopírováno ✓" : "Nešlo — zkopíruj ručně";
            setTimeout(() => { kopirovat.textContent = "Kopírovat zpět do ML"; }, 2500);
        };

        const stav = { data: null, sleva: { nejlepsi: 0, moje: 0, dostupne: false }, idx: null, idxId: null,
                       hraci: null, cast: null, mojeSK: null, zeme: null, hlavicka: null,
                       hracRozbalen: null, naHraceSbaleno: nactiNaHraceSbaleno(),
                       davka: null, moRozbaleno: {},
                       davkaHrace: null,
                       rozhodnuti: nactiRozhodnuti(), rozhodnutiOs: nactiRozhodnutiOs(),
                       rucni: null, presunuto: [],
                       zFormulare: null, revize: 0 };

        function zmenaDat() { stav.revize++; }

        const textListu = () => vstup.value.trim() ? vstup.value : zpetnyText.value;

        function srovnejPole(nk) {
            if (stav.poleAuto == null || vstup.value !== stav.poleAuto) return;
            const ceka = nk.zapis.some(n => FAZE_CTENI[n.druh]) || nk.otazka.length || nk.sekce.length || nk.nasobek.length;
            stav.poleAuto = ceka ? zpetnyText.value : "";
            vstup.value = stav.poleAuto;
        }

        function prectiZnovu(text) {
            if (vstup.value.trim()) {
                if (vstup.value === stav.poleAuto) stav.poleAuto = text;
                vstup.value = text;
                try { localStorage.setItem(odecLigaKlic("ml"), text); } catch (e) { }
            }
            stav.data = parseML(text, { hraci: stav.hraci, zemeIdx: stav.idx, rozhodnuti: stav.rozhodnuti });
            stav.rucni = null;
            presunHotove();
            vykresli();
            ulozHotovy(zpetnyText.value);
            otevriOknoTed();
        }

        async function zemeProSoupisku() {
            if (stav.zeme) return stav.zeme;
            try {
                const M = window.DarkElfUtils.MapAPI;
                await M.fetch();
                const c = window.DarkElfUtils.Cache.get("api", "map_json");
                if (c && c.zeme && !(M._patriPrihlasenemu && !M._patriPrihlasenemu(c))) return c.zeme;
            } catch (e) { }
            return null;
        }

        function mojeAliance() {
            try {
                const h = stav.hlavicka || window.DarkElfUtils.MapAPI.getHeader();
                return h && h.id_aliance != null ? String(h.id_aliance) : null;
            } catch (e) { return null; }
        }

        function naplnSoupiskuVolby(aliance) {
            const volba = nactiSoupiskuVolbu(), moje = mojeAliance();
            const vybrana = id => volba.some(a => a.id === id);
            soupiska.nadpis.textContent = "Soupiska: " + (volba.length ? volba.map(a => a.nazev).join(", ") : "vypnuto")
                + (soupiska.otevreny() ? " ▴" : " ▾");
            const posun = soupiska.seznam.scrollTop;
            soupiska.seznam.textContent = "";
            const seznam = aliance || [];
            seznam.forEach(a => zaskrtavatko(soupiska.seznam, "data-aliance", a.id, vybrana(a.id),
                a.nazev + (a.id === moje ? " (moje)" : "") + " · " + a.hracu, "#BB7755", ano => zmenSoupisku(a, ano)));

            volba.filter(v => !seznam.some(a => a.id === v.id)).forEach(v => zaskrtavatko(soupiska.seznam, "data-aliance", v.id, true,
                v.nazev + (aliance ? " (není v mapě)" : ""), "#777", ano => zmenSoupisku(v, ano)));
            soupiska.seznam.scrollTop = posun;
        }

        async function obnovSoupiskuVolby() {
            const zeme = await zemeProSoupisku();
            if (zeme) naplnSoupiskuVolby(alianceVMape(zeme));
        }

        function soupiskaHlaska(text) {
            soupiskaInfo.textContent = text || "";
            soupiskaInfo.style.display = text ? "block" : "none";
        }

        async function doplnSoupiskuDoListu() {
            const volba = nactiSoupiskuVolbu();
            if (!volba.length || !stav.data) return;
            const zeme = await zemeProSoupisku();
            if (!zeme) {
                soupiskaHlaska("Soupisku beru z mapy a ta se nenačetla.");
                return;
            }
            soupiskaHlaska(volba.map(a => {
                const hraci = soupiskaAliance(zeme, a.id);
                if (!hraci.length) return "„" + a.nazev + "“ nemá v mapě žádnou zem.";
                const v = doplnSoupisku(stav.data, hraci), co = [];
                if (v.pridano || v.opraveno) zmenaDat();
                if (v.pridano) co.push("+" + v.pridano + " " + (v.pridano === 1 ? "hráč" : v.pridano < 5 ? "hráči" : "hráčů"));
                if (v.opraveno) co.push("opraven počet zemí u " + v.opraveno);
                if (v.nejde.length) co.push("nejde zapsat: " + v.nejde.join(", "));
                return a.nazev + ": " + (co.length ? co.join(", ") : "beze změny");
            }).join("\n"));
        }

        soupiskaInfo.style.whiteSpace = "pre-line";
        soupiska.nadpis.onclick = (e) => {
            e.preventDefault();
            soupiska.seznam.style.display = soupiska.otevreny() ? "none" : "block";
            naplnSoupiskuVolby(null);
            obnovSoupiskuVolby();
        };

        async function zmenSoupisku(aliance, ano) {
            const volba = nactiSoupiskuVolbu().filter(a => a.id !== aliance.id);
            if (ano) volba.push({ id: aliance.id, nazev: aliance.nazev });
            ulozSoupiskuVolbu(volba);
            const zeme = await zemeProSoupisku();
            naplnSoupiskuVolby(zeme ? alianceVMape(zeme) : null);
            if (!ano) {
                if (!stav.data || !(stav.data.hraci || []).length) { soupiskaHlaska(""); return; }

                const pryc = odeberPrazdneHrace(stav.data, volba.length ? soupiskaAliance(zeme, aliance.id).map(h => h.jmeno) : null);
                const zbylo = stav.data.hraci.length;
                if (pryc) { zmenaDat(); vykresli(); ulozHotovy(zpetnyText.value); }
                soupiskaHlaska((pryc ? "Z listu pryč " + pryc + " prázdných řádků hráčů." : "")
                    + (zbylo && !volba.length ? " " + zbylo + " zůstává — mají útok nebo poznámku." : ""));
                return;
            }
            if (stav.data) {
                await doplnSoupiskuDoListu();
                vykresli();
                ulozHotovy(zpetnyText.value);
            } else if (!vstup.value.trim()) {

                tlacitko.click();
            } else {
                soupiskaHlaska("Hráči se doplní po Přechroustat.");
            }
        }

        const hlavickaMapy = () => {
            try { return stav.hlavicka || window.DarkElfUtils.MapAPI.getHeader(); } catch (e) { return null; }
        };
        const mojeMiry = () => nactiMiry(hlavickaMapy());

        const jmenoUctu = (ja) => (ja && (ja.hrac || ((stav.zeme || []).filter(z => String(z.id_hrac) === String(ja.id_hrace))[0] || {}).hrac)) || "";
        function poZmeneMiru() {
            kresliMiry();
            if (stav.data) vykresli();
            prekresliFormular("");
        }

        function kresliMiry() {
            const ja = hlavickaMapy(), zapsane = zapsaneMiry(ja), miry = zapsane || {}, sousedi = stav.sousedi, jmeno = jmenoUctu(ja);
            mirBox.nadpis.textContent = "Míry" + (jmeno ? " · " + jmeno : "") + ": " + (zapsane ? Object.keys(miry).length : "nevyplněné")
                + (mirBox.otevreny() ? " ▴" : " ▾");
            mirBox.nadpis.style.color = (zapsane || !ja) ? "#aa88dd" : "#ffaa33";
            const posun = mirBox.seznam.scrollTop;
            mirBox.seznam.textContent = "";
            const T = (window.DarkElfUtils.TreatiesAPI || {}).TreatyTypes || {};
            const radek = (h, popis, barva) => zaskrtavatko(mirBox.seznam, "data-mir", h.id, !!miry[h.id], h.hrac + " · " + popis,
                miry[h.id] ? "#88bb66" : barva, ano => { ulozMir(ja, h.id, h.hrac, ano); poZmeneMiru(); });
            (sousedi || []).forEach(h => {
                const smlouva = h.valka ? "válka" : ((T[h.smlouva] || {}).cz || "bez smlouvy").toLowerCase();
                radek(h, smlouva + " · " + h.hranic + "×", h.valka ? "#ff8866" : "#BB7755");
            });
            if (sousedi && !sousedi.length) mirBox.seznam.appendChild(document.createTextNode("Žádný cizí soused."));

            const jeSoused = id => (sousedi || []).some(h => h.id === String(id));
            Object.keys(miry).filter(id => !jeSoused(id)).sort((a, b) => miry[a].localeCompare(miry[b], "cs"))
                .forEach(id => radek({ id: id, hrac: miry[id] }, sousedi ? "nesousedí" : "mír", "#BB7755"));
            const dalsi = {};
            (stav.zeme || []).forEach(z => { if (z.hrac && z.id_hrac != null && ja && !jeNaseZem(z, ja) && !miry[z.id_hrac] && !jeSoused(z.id_hrac)) dalsi[z.id_hrac] = z.hrac; });
            const ids = Object.keys(dalsi).sort((a, b) => dalsi[a].localeCompare(dalsi[b], "cs"));
            if (ids.length) {
                const s = document.createElement("select");
                s.id = "ml_mir_dalsi";
                s.style.cssText = "width:100%;margin-top:4px;font-size:11px;";
                s.appendChild(new Option("+ přidat dalšího hráče…", ""));
                ids.forEach(id => s.appendChild(new Option(dalsi[id], id)));
                s.onchange = () => { if (s.value) { ulozMir(ja, s.value, dalsi[s.value], true); poZmeneMiru(); } };
                mirBox.seznam.appendChild(s);
            }
            if (ja && !zapsane) {
                const a = document.createElement("a");
                a.href = "#";
                a.setAttribute("data-akce", "mir-zadny");
                a.textContent = "✓ Žádný mír nemá";
                a.style.cssText = "display:block;margin-top:4px;color:#ffaa33;";
                a.onclick = (e) => { e.preventDefault(); ulozMir(ja); poZmeneMiru(); };
                mirBox.seznam.appendChild(a);
            }
            mirBox.seznam.scrollTop = posun;
        }

        async function obnovMiry() {
            const U = window.DarkElfUtils;
            const zeme = await zemeProSoupisku(), ja = hlavickaMapy();
            let smlouvy = null;
            try { smlouvy = U.TreatiesAPI ? await U.TreatiesAPI.fetch() : null; } catch (e) { smlouvy = null; }
            stav.sousedi = (zeme && ja && smlouvy)
                ? sousedniHraci(sousedeZeSmluv(smlouvy), zeme, indexZemiPodleId(zeme), ja) : null;
            mirBox.info.textContent = stav.sousedi ? "" : "Smlouvy nebo mapa se nenačetly, sousedy neznám.";
            mirBox.info.style.display = (mirBox.otevreny() && !stav.sousedi) ? "block" : "none";
            kresliMiry();
        }

        mirBox.nadpis.onclick = (e) => {
            e.preventDefault();
            mirBox.seznam.style.display = mirBox.otevreny() ? "none" : "block";
            kresliMiry();
            if (mirBox.otevreny()) obnovMiry(); else mirBox.info.style.display = "none";
        };
        kresliMiry();

        function bezMiru(r) {
            const mir = (r.kouzlo && r.kouzlo.typ === "cervene") ? zemeSMirem(r.zeme, stav.idx, mojeMiry()) : [];
            const jmena = mir.map(x => x.zeme);
            return { zeme: r.zeme.filter(z => jmena.indexOf(z) === -1), vynechano: mir };
        }
        const vypisMiru = mir => mir.map(x => skAttrSafe(x.zeme) + " (" + skAttrSafe(x.hrac) + ")").join(", ");

        naplnSoupiskuVolby(null);

        function ulozHlidani(volby) {
            try {
                localStorage.setItem(odecLigaKlic("ml_hlidat"),
                    JSON.stringify({ datum: dnesniDatum(), volby: volby }));
            } catch (e) { }
        }

        function otazkyHlidani() {
            const volby = nactiHlidani();
            const videne = {}, out = [];
            vsechnyRadky(stav.data).forEach(r => {
                if (r.kat === KAT_ZAKOUZLENO || !maMOiSK(r)) return;
                const klic = klicHlidani(r);
                if (videne[klic] || volby[klic]) return;
                videne[klic] = true;
                out.push({ klic: klic, stitek: stitekRadku(r)
                                + (r.skmax ? "_SKmax" : ("_SK" + r.skMin + "+")),
                           mo: r.mo, sk: r.skmax ? "nejsilnější v alianci" : ("aspoň " + r.skMin),
                           zeme: r.zeme.slice() });
            });
            return out;
        }

        function rozhodniHlidani(klic, jak) {
            const volby = nactiHlidani();
            volby[klic] = jak;
            ulozHlidani(volby);
            zmenaDat();
            vykresli();
            ulozHotovy(zpetnyText.value);
            otevriOknoTed();
        }

        function nactiIgnor() {
            try {
                const u = JSON.parse(localStorage.getItem(odecLigaKlic("ml_ignor")));
                if (!u || u.datum !== dnesniDatum()) return {};
                return u.klice || {};
            } catch (e) { return {}; }
        }

        function ulozIgnor(klice) {
            try {
                localStorage.setItem(odecLigaKlic("ml_ignor"),
                    JSON.stringify({ datum: dnesniDatum(), klice: klice }));
            } catch (e) { }
        }

        function sekceNasobku() {
            const otazky = stav.data ? otazkyNasobku(stav.data, textListu()) : [];
            if (!otazky.length) return [];
            return [{
                nadpis: "✱ Násobek u spojeného štítku", barva: "#ffcc66",
                napoveda: "U `2×VŠV+PZ` se nedá poznat, jestli má být dvakrát obojí, "
                          + "nebo jen jedno z nich. Dokud nerozhodneš, zůstane řádek "
                          + "v listu doslova a nikam se nepočítá. Po odpovědi se "
                          + "rozepíše na samostatné řádky, takže se už ptát nebudu.",
                kresli: (host) => vykresliNasobek(host, otazky)
            }];
        }

        function klicNalezu(druh, n) {
            const c = (x) => (x == null ? "" : String(x));
            const kl = (pole) => pole.map(c).join("|");
            switch (druh) {
                case "zapis":    return kl(["zapis", n.druh, n.cast, n.popis]);
                case "otazka":   return kl(["otazka", n.klic]);
                case "mo":       return kl(["mo", n.zeme, n.vListu, n.mapa]);
                case "neprosle": return kl(["neprosle", n.zeme, n.kouzlo, n.duvod, n.sila,
                                            n.pozadavek, n.mapa, n.pocet, n.potreba]);
                case "osy":      return kl(["osy", n.zeme, n.kouzlo, n.druh, n.pozadovano,
                                            n.dodano, (n.osy || [n.osa]).join("+")]);
                case "zak":      return kl(["zak", n.zeme, n.kouzlo, n.duvod, n.sila,
                                            n.pozadavek, n.pocet, n.potreba]);
                case "dupl":     return kl(["dupl", n.zeme, n.kouzlo,
                                            (n.kdo || []).slice().sort().join("+")]);
                case "hrac":     return kl(["hrac", n.jmeno, n.vListu, n.naMape]);

                case "utok":     return kl(["utok", n.jmeno, n.zeme, n.sila]);
                case "dobyvani": return kl(["dobyvani", n.zeme, n.kouzlo, n.duvod,
                                            stitekRadku(n.radek)]);
            }
            return druh + "|" + JSON.stringify(n);
        }

        function popisNalezu(druh, n) {
            const zk = (k) => window.DarkElfUtils.Spells.zkratka(k);
            const bezMO = (x) => (x && /^MO/.test(x)) ? x.replace(/^MO/, "") : "0";
            switch (druh) {
                case "zapis":    return (n.radek ? "ř. " + n.radek + ": " : "") + (n.cast || "")
                                        + " — " + (n.popis || "");
                case "otazka":   return "„" + n.text + "“ — hráč, nebo poznámka?";
                case "mo":       return n.zeme + " — MO(" + bezMO(n.vListu) + "→"
                                        + bezMO(n.navrh) + ")";
                case "neprosle": return n.zeme + " " + zk(n.kouzlo) + " — neprošlo, síla " + n.sila;
                case "osy":      return n.zeme + " " + zk(n.kouzlo) + " — škála";
                case "zak":      return n.zeme + " " + zk(n.kouzlo) + " — v Zakouzleno, ale nesedí";
                case "dupl":     return n.zeme + " " + zk(n.kouzlo) + " — poslali totéž ("
                                        + (n.kdo || []).join(", ") + ")";
                case "hrac":     return n.jmeno + " — v listu " + n.vListu + ", na mapě "
                                        + n.naMape;
                case "utok":     return n.zeme + " — jde na ni útok (" + n.jmeno + ")";
                case "dobyvani": return n.zeme + " " + zk(n.kouzlo) + " — dobýváme";
            }
            return druh;
        }

        function nalezyKVyrizeni() {
            const ign = nactiIgnor();
            const out = { ignorovane: [] };
            const rozdel = (druh, pole) => {
                out[druh] = [];
                (pole || []).forEach(n => {
                    const k = klicNalezu(druh, n);
                    if (ign[k]) out.ignorovane.push({ klic: k, popis: popisNalezu(druh, n) });
                    else out[druh].push(n);
                });
            };
            const d = stav.data;
            rozdel("zapis", d ? chybyZapisu(d, stav.idx, textListu(), stav.cast, stav.rozhodnutiOs) : []);
            rozdel("otazka", d ? otazkyKRozhodnuti(d, textListu()) : []);
            const volby = nactiHlidani();
            rozdel("mo", (d && stav.idx) ? kontrolaMO(d, stav.idx, undefined, volby).nesedi : []);
            const ali = !!(d && stav.idx && stav.cast);
            rozdel("neprosle", ali ? neprosleVPlanu(d, stav.cast, stav.idx, volby) : []);
            rozdel("osy", ali ? slucOsy(kontrolaOs(d, stav.cast, stav.idx)
                                        .filter(x => x.druh !== "konflikt")) : []);
            rozdel("zak", ali ? kontrolaZakouzleno(d, stav.cast, stav.idx).nalezy : []);
            const vListu = ali ? idsZListu(d, stav.idx) : {};
            rozdel("dupl", ali ? duplicityVAlianci(stav.cast).filter(x => vListu[x.id]) : []);
            rozdel("utok", d ? utokyKRozhodnuti(d.hraci, stav.zeme, stav.cast, stav.utoky) : []);

            rozdel("dobyvani", d ? kontrolaDobyvani(d, stav.idx, stav.utoky) : []);
            rozdel("hrac", nesediPoctyHracu());
            out.hlidani = otazkyHlidani();
            out.sekce = d ? otazkySekci(d, textListu()) : [];
            out.nasobek = d ? otazkyNasobku(d, textListu()) : [];
            return out;
        }

        function ignoruj(druh, n) {
            const k = nactiIgnor();
            k[klicNalezu(druh, n)] = true;
            ulozIgnor(k);
            vykresli();
            otevriOknoTed();
        }

        function vratIgnor(klic) {
            const k = nactiIgnor();
            delete k[klic];
            ulozIgnor(k);
            vykresli();
            otevriOknoTed();
        }

        function poOpraveVOkne() {
            zmenaDat();
            vykresli();
            ulozHotovy(zpetnyText.value);
            otevriOknoTed();
        }

        function vykresliHaje(kam) {
            if (!stav.idx || !stav.data) return;
            const haje = hajeKZbourani(stav.data, stav.cast, stav.idx, stav.idxId);
            const klic = "haj|" + haje.map(h => h.id).sort().join(",");
            if (!haje.length || nactiIgnor()[klic]) return;
            const d = document.createElement("div");
            d.id = "ml_haje";
            d.style.cssText = "margin-top:6px;padding:3px 5px;border-left:3px solid #66aa44;background:rgba(102,170,68,0.10);color:#a8d890;text-align:left;";
            const slabe = haje.some(h => h.slabe.length);
            d.title = "V těchhle tvých zemích stojí magický háj (+10 proti červeným kouzlům) a míří na ně červené kouzlo.\n"
                + "Dokud ho nezbouráš, kouzla do síly 10 nad obranu se odrazí. List se kvůli tomu nemění.";
            d.appendChild(document.createTextNode("🌳 Zbourej háj (" + haje.length + "): "));
            haje.forEach((h, i) => {
                if (i) d.appendChild(document.createTextNode(", "));
                const a = odkazNaMapu(h.id);
                a.textContent = h.zeme;
                a.style.cssText = "color:" + (h.slabe.length ? "#ff8866" : "#a8d890") + ";text-decoration:underline dotted;";
                if (h.slabe.length) a.title = "Letí sem kouzlo silou " + h.slabe.join(", ") + ", s hájem se odrazí.";
                d.appendChild(a);
            });
            if (slabe) {
                const s = document.createElement("div");
                s.style.cssText = "color:#ff8866;";
                s.textContent = "Na červeně napsané země už letí kouzlo, které se s hájem odrazí.";
                d.appendChild(s);
            }
            kam.appendChild(sAkcemi(d, null, "", () => {
                const k = nactiIgnor();
                k[klic] = true;
                ulozIgnor(k);
                vykresli();
            }, "haj"));
        }

        function sAkcemi(d, naOk, okTitulek, naIgnor, akce) {
            const o = document.createElement("span");
            o.style.cssText = "display:block;flex:1 1 auto;min-width:0;";
            while (d.firstChild) o.appendChild(d.firstChild);
            d.appendChild(o);
            d.style.display = "flex";
            d.style.alignItems = "baseline";
            d.style.gap = "4px";
            d.appendChild(naOk
                ? glyfAkce(document, "✓", "#99cc88", okTitulek, naOk, akce ? akce + "-ok" : null)
                : glyfAkce(document, "", "", "", null));
            if (naIgnor) d.appendChild(glyfAkce(document, "✗", "#cc7766", TITULEK_IGNOR, naIgnor, "ignor"));
            return d;
        }

        function sVse(nadpis, kolik, titulek, naKlik, akce) {
            if (kolik < 2) return nadpis;
            const o = document.createElement("span");
            o.style.cssText = "display:block;flex:1 1 auto;min-width:0;";
            while (nadpis.firstChild) o.appendChild(nadpis.firstChild);
            nadpis.appendChild(o);
            nadpis.style.display = "flex";
            nadpis.style.alignItems = "baseline";
            nadpis.style.gap = "4px";
            const a = document.createElement("a");
            a.href = "#";
            a.textContent = "✓ vše";
            a.title = titulek;
            a.setAttribute("data-akce", akce);
            a.style.cssText = "flex:0 0 auto;color:#99cc88;text-decoration:none;cursor:pointer;"
                + "font-weight:normal;white-space:nowrap;";
            a.onclick = (ev) => { ev.preventDefault(); ev.stopPropagation(); naKlik(); };
            nadpis.appendChild(a);
            return nadpis;
        }

        function vsechnyRadky(data) {
            const out = [];
            ((data && data.sekce) || []).forEach(sek => sek.radky.forEach(r => out.push(r)));
            return out;
        }

        function sekceCteni() {
            const out = [];
            const sekceOtazky = otazkySekci(stav.data, textListu());
            if (sekceOtazky.length) {
                out.push({
                    nadpis: "🗂 Nadpis, kterému nerozumím", barva: "#ffcc66",
                    napoveda: "Neznámý nadpis se bere jako jméno hráče: řádky pod ním jdou do "
                              + "výchozí priority a nadpis se do listu nevrátí. Když je to "
                              + "kategorie, vyber ji — zapamatuju si to.",
                    kresli: (host) => vykresliSekce(host, sekceOtazky)
                });
            }

            sekceNasobku().forEach(x => out.push(x));
            return out;
        }

        function sekceRozhodnuti() {
            const out = [];
            const hlidani = otazkyHlidani();
            if (hlidani.length) {
                out.push({
                    nadpis: "⚖ Podle čeho hlídat", barva: "#ffcc66",
                    napoveda: "Řádek má MO i požadavek na sílu seslání. Dokud nerozhodneš, "
                              + "platí SK: MO se nekontroluje a slabý hod zůstane "
                              + "v „Pro jistotu překouzlit“. Odpověď platí do půlnoci.",
                    kresli: (host) => vykresliHlidani(host, hlidani)
                });
            }

            const utoky = nalezyKVyrizeni().utok;
            if (utoky.length) {
                out.push({
                    nadpis: "⚔ Jde na ni útok, a v // není (" + utoky.length + ")",
                    barva: "#ffcc66",
                    napoveda: "Podle seznamu útoků se ta zem dobývá, ale v listu o tom není "
                              + "ani slovo. ✓ ji dopíše mezi lomítka a kouzlení na hráče ji "
                              + "přeskočí. ✗ ji nechá v dávce Do útoku — to je na místě, "
                              + "když je ten útok jen testovací a nepočítáš, že projde.",
                    kresli: (host) => vykresliUtoky(host, utoky)
                });
            }

            return out;
        }

        function sekceOprav() {
            const out = [];
            if (stav.idx && stav.data) {
                out.push({
                    nadpis: "⚖ Kontrola MO proti mapě", barva: "#cc9944",
                    napoveda: "V listu je u těch zemí napsaná jiná obrana, než jakou ukazuje mapa. "
                              + "Přepsat opraví list, Nechat to schová do půlnoci.",
                    kresli: (host) => vykresliKontroluMO(host)
                });
            }
            if (stav.cast) {
                out.push({
                    nadpis: "⚔ Alianční kouzla", barva: "#cc9944",
                    kresli: (host) => vykresliAliancni(host)
                });
            }
            const dobyvani = nalezyKVyrizeni().dobyvani;
            if (dobyvani.length) {
                out.push({
                    nadpis: "⚔ Dobýváme, a letí tam červená (" + dobyvani.length + ")",
                    barva: "#cc9944",
                    napoveda: "Po dobytí je ta zem tvoje i s tou nespokojeností, takže na ni "
                              + "nemá smysl posílat nespo ani kletbu. ✓ zem z řádku smaže, "
                              + "✗ ji tam nechá do půlnoci — třeba když je ten útok jen "
                              + "testovací a nepočítáš, že projde.",
                    kresli: (host) => vykresliDobyvani(host, dobyvani)
                });
            }

            const hracNalezy = nalezyKVyrizeni().hrac;
            if (hracNalezy.length) {
                out.push({
                    nadpis: "👤 Soupiska hráčů", barva: "#aa88dd",
                    napoveda: "Počet zemí v listu nesedí s mapou. Opravit se to nedá — "
                              + "buď je mapa o pár minut starší, nebo hráč o zem přišel. "
                              + "✗ to schová do půlnoci.",
                    kresli: (host) => vykresliNesediHraci(host, hracNalezy)
                });
            }
            return out;
        }

        function sekceDoOkna() {
            return sekceCteni().concat(sekceRozhodnuti(), sekceOprav());
        }

        const FAZE_CTENI = { radek: true, zem: true };
        const FAZE_ROZHODNUTI = { osaList: true };

        function cekaDole(kolik, nadpis, napoveda) {
            return {
                nadpis: nadpis, barva: "#777", napoveda: napoveda,
                kresli: (host) => {
                    host.textContent = kolik + " "
                        + (kolik === 1 ? "věc počká" : (kolik < 5 ? "věci počkají" : "věcí počká"))
                        + ", až bude hotové tohle nahoře.";
                }
            };
        }

        function otevriOknoTed() {
            if (!stav.data) return;
            const nk = nalezyKVyrizeni();
            nk.zapis.forEach(n => {
                n.ignorDruh = "zapis";

                n.opravitRadek = !!FAZE_CTENI[n.druh] && !/^čeká/.test(n.popis);
            });
            nk.otazka.forEach(n => { n.ignorDruh = "otazka"; });

            const zapisCteni = nk.zapis.filter(n => FAZE_CTENI[n.druh]);
            const zapisRozh = nk.zapis.filter(n => FAZE_ROZHODNUTI[n.druh]);
            const zapisOprav = nk.zapis.filter(n => !FAZE_CTENI[n.druh] && !FAZE_ROZHODNUTI[n.druh]);
            const cteni = sekceCteni();
            const rozhodnuti = sekceRozhodnuti();

            const vRozhodnuti = zapisRozh.length + nk.hlidani.length + nk.utok.length;
            const vOpravach = zapisOprav.length + nk.mo.length + nk.neprosle.length
                + nk.osy.length + nk.zak.length + nk.dupl.length + nk.hrac.length
                + nk.dobyvani.length;

            const faze = (zapisCteni.length || nk.otazka.length || cteni.length) ? 1
                : ((zapisRozh.length || rozhodnuti.length) ? 2 : 3);
            stav.faze = faze;

            let zapisOkna, sekceOkna;
            if (faze === 1) {
                zapisOkna = zapisCteni;
                sekceOkna = cteni;
                if (vRozhodnuti + vOpravach) {
                    sekceOkna = sekceOkna.concat([cekaDole(vRozhodnuti + vOpravach,
                        "⏭ Zbytek až po přečtení listu",
                        "Nejdřív to nahoře: opravy v poli s ML a otázky, podle kterých se list čte. "
                        + "Každá z nich list přečte znovu, a co bys mezitím opravil (MO, kolize), "
                        + "by se ztratilo. Pak přijdou rozhodnutí a nakonec opravy MO a kolize. "
                        + "Co opravit nejde, odklikni ✗ — do půlnoci nic nedrží.")]);
                }
            } else if (faze === 2) {
                zapisOkna = zapisRozh;
                sekceOkna = rozhodnuti;
                if (vOpravach) {
                    sekceOkna = sekceOkna.concat([cekaDole(vOpravach,
                        "⏭ Opravy MO a kolize až po rozhodnutí",
                        "Podle čeho hlídat rozhoduje, jestli se u řádku MO vůbec kontroluje, "
                        + "a útok, jestli na zem ještě kouzlit. Proto až potom.")]);
                }
            } else {
                zapisOkna = zapisOprav;
                sekceOkna = sekceOprav();
            }

            otevriOkno(zapisOkna, vstup, nk.otazka, {
                ignoruj: ignoruj,
                vratIgnor: vratIgnor,
                ignorovane: nk.ignorovane,
                prekresli: () => otevriOknoTed(),
                hraci: stav.hraci || [],
                naHrace: (klic, jmeno) => {
                    stav.rozhodnuti[klic] = { typ: "hrac", jmeno: jmeno || "" };
                    poRozhodnuti();
                },
                naPoznamku: (klic) => {
                    stav.rozhodnuti[klic] = { typ: "poznamka" };
                    poRozhodnuti();
                },
                zapomen: () => {
                    stav.rozhodnuti = {};
                    stav.rozhodnutiOs = {};
                    ulozRozhodnutiOs(stav.rozhodnutiOs);
                    poRozhodnuti();
                },

                zvysNasobek: (n) => {
                    if (!n || !n.osaNalez) return;
                    zvysNasobek([n.osaNalez]);
                    zmenaDat();
                    stav.rozhodnutiOs[klicOsy(n.osaNalez)] = true;
                    ulozRozhodnutiOs(stav.rozhodnutiOs);
                    vykresli();
                    ulozHotovy(zpetnyText.value);
                    otevriOknoTed();
                },

                smazZemZRadku: (zeme, radek, sekce) => {
                    if (!radek || !sekce) return;
                    smazZeZeme([{ zeme: zeme, radek: radek, sekce: sekce }]);
                    zmenaDat();
                    vykresli();
                    ulozHotovy(zpetnyText.value);
                    otevriOknoTed();
                },
                smazZem: (n) => {
                    if (!n || !n.osaNalez) return;
                    smazZeZeme([n.osaNalez]);
                    zmenaDat();
                    vykresli();
                    ulozHotovy(zpetnyText.value);
                    otevriOknoTed();
                },
                opravZem: (n) => {
                    if (!n || !n.navrh) return;
                    const puvodni = textListu();
                    if (puvodni.slice(n.od, n.do) !== n.cast) return;
                    prectiZnovu(puvodni.slice(0, n.od) + n.navrh.join(",") + puvodni.slice(n.do));
                },

                prepisRadek: (n, novy) => {
                    const radky = textListu().split("\n");
                    if (!novy.trim() || radky[n.radek - 1] !== n.textRadku) return false;
                    radky[n.radek - 1] = novy.trim();
                    prectiZnovu(radky.join("\n"));
                    return true;
                },
                roletkaKouzel: () => roletkaVsechKouzel(null)
            }, sekceOkna);
        }

        function poRozhodnuti() {
            ulozRozhodnuti(stav.rozhodnuti);
            prectiZnovu(textListu());
        }

        function vykresli() {
            vystup.innerHTML = "";

            if (stav.zFormulare) vykresliZFormulare();
            if (!stav.data) return;

            if (stav.data.hlavicka) {
                const h = stav.data.hlavicka;
                const dnes = new Date();
                const sedi = (h.den === dnes.getDate()) && (h.mesic === (dnes.getMonth() + 1));
                const d = document.createElement("div");
                d.style.cssText = "margin-bottom:4px;color:" + (sedi ? "#88bb66" : "#ff8866") + ";";
                d.textContent = sedi
                    ? (h.text + " — datum sedí")
                    : (h.text + " ⚠ dnes je " + dnes.getDate() + "." + (dnes.getMonth() + 1) + ". — je to včerejší list?");
                vystup.appendChild(d);
            }

            const varovani = popisStarychDat();
            if (varovani) {
                const v = document.createElement("div");
                v.className = "ml-stara-data";
                v.style.cssText = "margin-bottom:4px;color:#ffaa44;";
                v.textContent = "⚠ " + varovani;
                v.title = "Co je zakouzlené, se teď nemusí přesunout. Dej ⟳ a teprve pak kouzli.";
                vystup.appendChild(v);
            }

            let celkemMin = 0, celkemMax = 0, celkemZemi = 0;

            let rezervaMin = 0, rezervaMax = 0, rezervaZemi = 0;
            let hotovoZemi = 0;

            const tab = document.createElement("table");
            tab.style.cssText = "width:100%;border-collapse:collapse;font-size:11px;table-layout:fixed;";
            let rucniVykreslen = false;

            const stariMs = stariSnimkuMs(stav.hlavicka);
            if (stariMs != null) {
                const stare = stariMs >= SNIMEK_STARY_MS;
                const d = document.createElement("div");
                d.style.cssText = "margin-bottom:4px;color:" + (stare ? "#cc9944" : "#777") + ";";
                d.textContent = "data z mapy: " + stariText(stariMs) + (stare ? " — dej ⟳" : "");
                d.title = "Snímek serveru z " + stav.hlavicka.cache_date + "."
                    + "\nExport se na serveru cachuje 2 minuty, takže po verbování"
                    + " je MO vlastních zemí chvíli spočítaná ze starého počtu mágů."
                    + "\n⟳ stáhne to nejnovější, co server má.";
                vystup.appendChild(d);
            }

            vykresliNaHrace(vystup);

            poradiProVystup(stav.data).forEach(sek => {

                const hotovo = (sek.nazev === KAT_ZAKOUZLENO);
                const rezerva = (sek.nazev === KAT_JISTOTA);

                if (sek.nazev) {
                    const trH = document.createElement("tr");
                    const tdH = document.createElement("td");
                    tdH.colSpan = 2;
                    tdH.style.cssText = "padding:5px 0 1px 0;font-weight:bold;color:"
                        + (hotovo ? "#777" : (rezerva ? "#99aa88" : "#cc9944")) + ";";
                    tdH.textContent = sek.nazev;
                    if (rezerva) {
                        tdH.title = "Řádky s `_SKmax` si řekly o seslání nejsilnější SK "
                            + "v alianci, ale dodaná síla nedosáhla prahu. Sešli znovu silněji, "
                            + "až zbude mana a limit.";
                    }
                    trH.appendChild(tdH);
                    tab.appendChild(trH);
                }

                (hotovo ? sek.radky : rozpadPodleMO(sek.radky)).forEach(r => {
                    const c = cenaRadku(r, stav.sleva.nejlepsi);
                    if (hotovo) { hotovoZemi += c.kusu; }
                    else if (rezerva) { rezervaMin += c.min; rezervaMax += c.max; rezervaZemi += c.kusu; }
                    else { celkemMin += c.min; celkemMax += c.max; celkemZemi += c.kusu; }

                    const tr = document.createElement("tr");

                    const neuPopis = r.neu
                        ? r.zeme.map(jm => moznostiNeu(jm, stav.idx ? stav.idx[normalizeText(jm)] : null,
                                                       denZMapy(null)))
                                .filter(Boolean)
                        : [];
                    tr.title = r.zeme.join(", ")
                        + ((r.poznamky && r.poznamky.length) ? ("\n\npoznámky: " + r.poznamky.join(" · ")) : "")
                        + (neuPopis.length ? ("\n\n" + neuPopis.join("\n")) : "");

                    const tdK = document.createElement("td");
                    tdK.style.cssText = "vertical-align:top;padding:1px 4px 1px 4px;width:46%;"
                        + "border-left:2px solid "
                        + (hotovo ? "#555" : (r.kouzlo.typ === "zlute" ? "#EEBB11" : "#CC3322")) + ";"
                        + (hotovo ? "color:#888;" : "");

                    const klicRadku = klicSlouceni(r);
                    if (!hotovo) {
                        tdK.style.cssText += "cursor:pointer;";
                        tdK.setAttribute("data-akce", "upravit");
                        tdK.title = "Klikni: upravit řádek (MO, kouzlo, počet seslání, země)";
                        tdK.onclick = () => {
                            stav.rucni = (stav.rucni && stav.rucni.klic === klicRadku)
                                ? null
                                : { klic: klicRadku, kouzlo: r.kouzlo, mo: r.mo,
                                    nasobek: r.nasobek, skmax: !!r.skmax,
                                    zeme: r.zeme.slice(), smazane: [] };
                            vykresli();
                        };
                    }
                    const zkratka = (r.varianty && r.varianty.length)
                        ? r.varianty.map(n => window.DarkElfUtils.Spells.zkratka(n)).join("/")
                        : window.DarkElfUtils.Spells.zkratka(r.kouzlo.nazev);
                    tdK.textContent = (r.prio ? "❗ " : "")
                        + zkratka.charAt(0).toUpperCase() + zkratka.slice(1)
                        + (r.nasobek > 1 ? " " + r.nasobek + "×" : "")
                        + (r.mo ? " " + r.mo : "")
                        + (r.skmax ? " SKmax" : "")
                        + (r.skMin ? " SK" + r.skMin + "+" : "")
                        + (r.poznamka ? " (" + r.poznamka + ")" : "");

                    if (!hotovo && r.skmax && stav.mojeSK && stav.cast) {
                        const smim = zpusobilySKmax(stav.mojeSK.max, stav.cast);
                        const nutno = prahSKmaxSily(stav.cast);
                        tdK.style.cssText += smim ? "color:#aaffaa;font-weight:bold;" : "color:#888;";

                        tdK.title = (smim
                                ? ("Tohle můžeš seslat ty — tvoje SK " + stav.mojeSK.max
                                   + " je v 80% rozptylu nejsilnějšího v alianci.")
                                : "Chce to někoho silnějšího (80 % nejvyšší SK v alianci).")
                            + (nutno ? ("\nHotové to bude až sesláním nad " + nutno
                                        + " — pod tím to zůstane v „Pro jistotu překouzlit"
                                        + " s větší SK“, protože síla seslání je náhodná.") : "")
                            + "\nManu členů nevidíme, jen zbývající kouzla."
                            + (tdK.title ? ("\n" + tdK.title) : "");
                    }

                    if (!hotovo && r.skMin && stav.mojeSK) {
                        const smim = (stav.mojeSK.max || 0) >= r.skMin;
                        tdK.style.cssText += smim ? "color:#aaffaa;font-weight:bold;" : "color:#888;";
                        tdK.title = (smim
                                ? ("Tohle můžeš seslat ty — tvoje SK " + stav.mojeSK.max
                                   + " dosáhne na " + r.skMin + ".")
                                : ("Chce to SK aspoň " + r.skMin + ", ty máš nejvýš "
                                   + stav.mojeSK.max + "."))
                            + "\nSíla seslání je náhodná, takže pod " + r.skMin
                            + " to zůstane v „Pro jistotu překouzlit s větší SK“."
                            + (tdK.title ? ("\n" + tdK.title) : "");
                    }

                    if (!hotovo && stav.mojeSK) {
                        const moRadku = (moRozsah(r.mo) || { min: 0 }).min;
                        const stupen = stupenSance(
                            sanceNaSeslani(moRadku, r.kouzlo.typ, stav.mojeSK));
                        if (stupen && stupen !== "jistota") {
                            tdK.style.cssText += (stupen === "nemacenu")
                                ? "color:#777;" : "color:#ff8866;";
                            const popis = popisSance(moRadku, r.kouzlo.typ, stav.mojeSK);
                            tdK.title = popis + (tdK.title ? ("\n" + tdK.title) : "");
                        }
                    }

                    const rasa = rasaRadku(r, mojeRasa());
                    if (!hotovo && rasa) {
                        tdK.style.cssText += rasa.moje
                            ? "color:#aaffaa;font-weight:bold;"
                            : "color:#666;font-weight:normal;";
                        tdK.title = (rasa.moje
                                ? ("Rasové kouzlo tvé rasy (" + rasa.kouzla + ") — tohle je na tobě.")
                                : ("Rasové kouzlo jiné rasy (" + rasa.kouzla + "), ty jsi " + rasa.ty
                                   + " — sešle ho někdo jiný."))
                            + (tdK.title ? ("\n" + tdK.title) : "");
                    }

                    const tdZ = document.createElement("td");
                    tdZ.style.cssText = "vertical-align:top;padding:1px 0;"
                        + (hotovo ? "color:#888;" : "");

                    const klicD = klicDavky(sek.nazev, klicRadku);
                    const vDavce = !!(stav.davka && stav.davka.poradi.indexOf(klicD) > -1);
                    const lzePricist = !!(stav.davka && !vDavce
                        && stav.davka.kouzlo === r.kouzlo.nazev
                        && stav.davka.nasobek === (r.nasobek || 1));

                    const pocet = document.createElement(hotovo ? "span" : "a");
                    pocet.textContent = (vDavce ? "✓ " : "") + r.zeme.length + " zemí";
                    if (!hotovo) {
                        pocet.href = "#";
                        pocet.setAttribute("data-akce", "radek");
                        pocet.title = vDavce
                            ? "Je v naložené dávce — klik ho zase odebere."
                            : (lzePricist
                                ? "Přičíst k naložené dávce (je to totéž kouzlo). Země se sečtou."
                                : "Naložit do kouzlení: kouzlo do K1…K5, země do herní buňky "
                                  + "a rovnou zaškrtnout na mapě.");
                        pocet.style.cssText = "color:" + (vDavce ? "#88bb66" : ((rasa && !rasa.moje) ? "#777" : "#ddd"))
                            + ";text-decoration:underline dotted;cursor:pointer;"
                            + (vDavce ? "font-weight:bold;" : "");
                        pocet.onclick = async (ev) => {
                            ev.preventDefault();

                            if (!vDavce && await uzZakouzleno(r)) return;

                            const mir = vDavce ? { zeme: r.zeme, vynechano: [] } : bezMiru(r);
                            stav.mirVynechano = mir.vynechano.length ? { klic: klicD, radek: r, zeme: mir.vynechano } : null;
                            if (!mir.zeme.length && mir.vynechano.length) {
                                stavKouzleni.style.display = "block";
                                stavKouzleni.innerHTML = hlaskaMiru();
                                return;
                            }
                            const v = naklikniRadek(Object.assign({}, r, { zeme: mir.zeme }), klicD);
                            stavKouzleni.style.display = "block";
                            if (!v) {
                                stavKouzleni.textContent = "Nenašel jsem herní formulář (roletky K1…K5).";
                                return;
                            }

                            if (v.prazdna) {
                                stavKouzleni.textContent = "Dávka je prázdná.";
                                vykresli();
                                return;
                            }
                            if (v.chyba) { stavKouzleni.textContent = v.chyba; vykresli(); return; }

                            const chce = (r.nasobek || 1);
                            const zkracene = (v.kolik && v.kolik < chce)
                                ? ("Naloženo " + v.kolik + "× z " + chce
                                   + "× — hra má jen pět roletek. Zbytek zůstane v ML. ")
                                : "";
                            prekresliFormular((v.mapa && v.mapa.chybi.length)
                                ? (zkracene + "⚠ Mapa nezná: " + v.mapa.chybi.join(", ")
                                   + ". Dokud to v buňce zůstane, hra seslání odmítne.")
                                : (zkracene + "Zkontroluj a dej „Seslat na napsané země“."));
                            vykresli();
                        };
                    }

                    const cenaEl = document.createElement("span");
                    cenaEl.style.cssText = "color:#88aadd;";
                    cenaEl.textContent = " · " + ((c.min === c.max) ? cz(c.max) : (cz(c.min) + "–" + cz(c.max)));

                    tdZ.appendChild(pocet);
                    tdZ.appendChild(cenaEl);
                    const mirRadku = hotovo ? [] : bezMiru(r).vynechano;
                    if (mirRadku.length) {
                        const m = document.createElement("span");
                        m.style.cssText = "color:#ff8866;cursor:help;";
                        m.textContent = " · mír " + mirRadku.length;
                        m.title = "Tady máš mír, k červenému kouzlu se nenaloží: " + mirRadku.map(x => x.zeme + " (" + x.hrac + ")").join(", ");
                        tdZ.appendChild(m);
                    }

                    tr.appendChild(tdK);
                    tr.appendChild(tdZ);
                    tab.appendChild(tr);

                    if (!hotovo && stav.rucni && stav.rucni.klic === klicRadku) {
                        rucniVykreslen = true;
                        const trE = document.createElement("tr");
                        const tdE = document.createElement("td");
                        tdE.colSpan = 2;
                        tdE.style.cssText = "padding:0;";
                        tdE.appendChild(vykresliRucniMO());
                        trE.appendChild(tdE);
                        tab.appendChild(trE);
                    }
                });
            });
            vystup.appendChild(tab);

            if (stav.rucni && !rucniVykreslen) vystup.appendChild(vykresliRucniMO());

            const souhrn = document.createElement("div");
            souhrn.style.cssText = "margin-top:6px;padding-top:4px;border-top:1px solid #553311;color:#ddd;";

            const seslano = hotovoZemi + rezervaZemi;
            souhrn.innerHTML = "<b>Sesláno " + seslano + "/" + (seslano + celkemZemi) + "</b>"
                + " · zbývá <b>" + celkemZemi + "</b> · <b>"
                + ((celkemMin === celkemMax) ? cz(celkemMax) : (cz(celkemMin) + "–" + cz(celkemMax)))
                + " many</b>";
            vystup.appendChild(souhrn);

            if (rezervaZemi) {
                const r2 = document.createElement("div");
                r2.style.cssText = "color:#99aa88;";
                r2.title = "Řádky s požadavkem na nejsilnější seslání (_SKmax), "
                    + "které dostaly slabý hod. Sešli je znovu s maximální SK, "
                    + "až zbude mana a limit kouzel.";
                r2.textContent = "Pro jistotu: " + rezervaZemi + " seslání · "
                    + ((rezervaMin === rezervaMax) ? cz(rezervaMax) : (cz(rezervaMin) + "–" + cz(rezervaMax)))
                    + " many navíc";
                vystup.appendChild(r2);
            }

            souhrn.title = "Počítají se seslání, ne země: 2× na čtyřech zemích = 8 seslání."
                + " Sesláno = Zakouzleno" + (rezervaZemi ? " + pro jistotu" : "")
                + ". Cena je jen za to, co zbývá.\n\n"
                + (stav.sleva.dostupne
                ? ("Rozptyl = nejlepší sleva v alianci " + stav.sleva.nejlepsi + " % … bez slevy."
                   + (stav.sleva.moje ? " Tvoje sleva " + stav.sleva.moje + " %." : " Ty slevu nemáš.")
                   + " Sleva platí jen na žlutá kouzla.")
                : "Alianční data nejsou načtená → cena je BEZ slevy.");

            vykresliHaje(vystup);
            const nk = nalezyKVyrizeni();
            const cekaji = pocetKVyrizeni(nk);

            const ignN = nk.ignorovane.length;
            const ignText = ignN ? (" · " + ignN + " ignorováno") : "";
            if (cekaji) {
                const upoz = document.createElement("a");
                upoz.href = "#";
                upoz.style.cssText = "display:block;margin-top:6px;padding-top:4px;"
                    + "border-top:1px solid #553311;color:#ffcc66;font-weight:bold;"
                    + "text-decoration:underline dotted;";

                upoz.textContent = "⚠ " + cekaji + " "
                    + (cekaji === 1 ? "věc čeká" : (cekaji < 5 ? "věci čekají" : "věcí čeká"))
                    + " na vyřízení" + ignText + " — otevřít";
                upoz.onclick = (ev) => { ev.preventDefault(); otevriOknoTed(); uhniMagii(!!najdiOkno()); };
                vystup.appendChild(upoz);
            } else if (stav.idx || stav.cast) {

                const odkaz = document.createElement("a");
                odkaz.href = "#";

                odkaz.style.cssText = "display:block;margin-top:6px;padding-top:4px;"
                    + "border-top:1px solid #553311;color:#cc9944;"
                    + "text-decoration:underline dotted;";
                odkaz.textContent = "kontroly a alianční přehled" + ignText + " — otevřít";
                odkaz.onclick = (ev) => { ev.preventDefault(); otevriOknoTed(); uhniMagii(!!najdiOkno()); };
                vystup.appendChild(odkaz);
            }

            if (stav.data.nezarazeno.length) {

                const podleDuvodu = {}, poradiD = [];
                stav.data.nezarazeno.forEach(line => {
                    const d = duvodNezarazeni(stav.data, line);
                    if (!podleDuvodu[d]) { podleDuvodu[d] = []; poradiD.push(d); }
                    podleDuvodu[d].push(line);
                });
                poradiD.forEach(d => {
                    const nez = document.createElement("div");
                    nez.style.cssText = "color:#996655;margin-top:4px;";
                    nez.textContent = "Nezařazeno (" + d + "): " + podleDuvodu[d].join(" | ");
                    vystup.appendChild(nez);
                });
            }

            const souhrnCeny = celkemZemi + " seslání · "
                + ((celkemMin === celkemMax) ? cz(celkemMax) : (cz(celkemMin) + "–" + cz(celkemMax)))
                + " many";

            let pokrok = null;
            if (stav.data && stav.idx && stav.cast) {
                pokrok = {};
                jizZakouzlenoVPlanu(stav.data, stav.cast, stav.idx).forEach(n => {
                    const potreba = n.potreba || 1;
                    if (potreba < 2 || n.pocet <= 0 || n.pocet >= potreba) return;
                    const k = klicPokroku(n.radek, n.zeme);
                    if (pokrok[k] == null) pokrok[k] = n.pocet;
                });
            }

            const dopisky = (stav.zeme && stav.cast && (stav.data.hraci || []).length)
                ? dopiskyProHrace(stav.data.hraci, stav.zeme, stav.cast) : null;
            zpetnyText.value = exportML(stav.data, souhrnCeny, null, pokrok, dopisky);
            srovnejPole(nk);
            zpetnyText.style.display = "block";
            kopirovat.style.display = "inline-block";
            kopirovat.textContent = "Kopírovat zpět do ML";

        }

        function pocetKVyrizeni(nk) {
            if (!stav.data) return 0;
            nk = nk || nalezyKVyrizeni();
            return nk.zapis.length + nk.otazka.length + nk.mo.length + nk.neprosle.length
                 + nk.osy.length + nk.zak.length + nk.dupl.length + nk.hrac.length
                 + nk.dobyvani.length + nk.utok.length
                 + nk.hlidani.length + nk.sekce.length + nk.nasobek.length;
        }

        function vykresliNaHrace(kam) {
            const hraci = (stav.data && stav.data.hraci) || [];
            if (!hraci.length) return;

            const blok = document.createElement("div");
            blok.style.cssText = "margin:2px 0 6px 0;padding:2px 0 4px 5px;"
                + "border-left:2px solid #7755aa;";
            kam.appendChild(blok);

            const nadpis = document.createElement("a");
            nadpis.href = "#";
            nadpis.setAttribute("data-akce", "nahrace-sbal");
            nadpis.style.cssText = "display:block;text-decoration:none;font-weight:bold;color:#aa88dd;";
            nadpis.textContent = (stav.naHraceSbaleno ? "▸ " : "▾ ")
                + "Kouzlení na hráče · " + hraci.length;
            nadpis.onclick = (ev) => {
                ev.preventDefault();
                stav.naHraceSbaleno = !stav.naHraceSbaleno;
                try { localStorage.setItem(odecLigaKlic("nahrace"),
                                           stav.naHraceSbaleno ? "1" : "0"); } catch (e) { }
                vykresli();
            };
            blok.appendChild(nadpis);
            if (stav.naHraceSbaleno) return;

            if (!stav.zeme) {
                const cekam = document.createElement("div");
                cekam.style.cssText = "color:#888;";
                cekam.textContent = "země hráčů jsou v mapě — bez ní se dávky rozdělit nedají";
                blok.appendChild(cekam);
                return;
            }

            const hlaska = document.createElement("div");
            hlaska.id = "ml_hrace_hlaska";
            hlaska.style.cssText = "color:#88bb66;margin-top:3px;display:none;";

            const popisSeslani = (pole) => pole.map(x => x.kouzlo + " " + x.sila
                                                    + " (" + x.kouzlic + ")").join(", ");

            const jeVeVyberu = (hrac, klic) => !!stav.davkaHrace
                && stav.davkaHrace.hrac === hrac
                && stav.davkaHrace.klice.indexOf(klic) > -1;

            function zemeVyberu(v) {
                const d = stav.davkaHrace;
                if (!d || d.hrac !== v.jmeno) return [];
                const out = [];
                v.skupiny.forEach(sk => {
                    if (d.klice.indexOf(sk.klic) === -1) return;
                    sk.kNalozeni.forEach(z => { if (out.indexOf(z) === -1) out.push(z); });
                });
                return out;
            }

            function nalozVyber(v) {
                const zeme = zemeVyberu(v);
                if (!zeme.length) {
                    stav.davkaHrace = null;
                    nalozZeme([], stav.idx);
                    vykresli();
                    return;
                }
                const n = nalozZeme(zeme, stav.idx);
                vykresli();
                const h = document.getElementById("ml_hrace_hlaska");
                if (!h) return;
                h.style.display = "block";
                h.style.color = "#88bb66";
                const kolikSk = stav.davkaHrace.klice.length;
                h.textContent = n
                    ? ("Naloženo " + n.pocet + " zemí z " + kolikSk
                       + (kolikSk === 1 ? " dávky" : " dávek") + " (" + stav.davkaHrace.klice.join(", ")
                       + "). Vyber kouzlo v K1…K5 sám.")
                    : "Nenašel jsem herní buňku se zeměmi.";
            }

            function prepniSkupinu(hrac, klic) {
                const d = (stav.davkaHrace && stav.davkaHrace.hrac === hrac)
                    ? stav.davkaHrace : { hrac: hrac, klice: [] };
                const i = d.klice.indexOf(klic);
                if (i > -1) d.klice.splice(i, 1); else d.klice.push(klic);
                stav.davkaHrace = d.klice.length ? d : null;
                stav.davka = null;
                const v = davkyProHrace(hracPodleJmena(hrac), stav.zeme, stav.cast, stav.utoky);
                nalozVyber(v);
            }

            const hracPodleJmena = (jm) => hraci.filter(h => h.jmeno === jm)[0] || null;

            const kusy = (n, a, b, c) => n + " " + (n === 1 ? a : (n < 5 ? b : c));

            const radekSkupiny = (v, sk, oddelit) => {
                const okraj = !oddelit ? ""
                    : (oddelit === "blok"
                        ? "border-top:2px solid rgba(255,170,102,0.55);"
                        : "border-top:1px solid rgba(170,136,221,0.22);");
                const tr = document.createElement("tr");

                const tdM = document.createElement("td");
                tdM.style.cssText = "width:34%;vertical-align:top;padding:2px 4px 2px 0;"
                    + "white-space:nowrap;" + okraj;

                const kolik = sk.kNalozeni.length;
                const vybrano = jeVeVyberu(v.jmeno, sk.klic);
                const hlavni = document.createElement(kolik ? "a" : "span");
                hlavni.style.cssText = "text-decoration:none;color:"
                    + (vybrano ? "#88bb66" : (kolik ? "#ddd" : "#777")) + ";"
                    + (vybrano ? "font-weight:bold;" : "")
                    + (kolik ? "text-decoration:underline dotted;" : "");
                hlavni.textContent = (vybrano ? "✓ " : "") + sk.klic;

                if (kolik) {
                    hlavni.href = "#";
                    hlavni.setAttribute("data-akce", "davka");
                    hlavni.style.cssText += "cursor:pointer;";
                    hlavni.title = (vybrano
                        ? "Je ve výběru — klik ji zase odebere."
                        : "Přidá " + kolik + " zemí do výběru (dá se naklikat víc MO "
                          + "najednou). Kouzlo pak vyber v patičce, nebo ručně v K1…K5.");
                    hlavni.onclick = (ev) => {
                        ev.preventDefault();
                        prepniSkupinu(v.jmeno, sk.klic);
                    };
                } else {
                    hlavni.title = "Na každou zem téhle dávky dnes už něco prošlo.";
                }
                tdM.appendChild(hlavni);

                tdM.appendChild(document.createTextNode(" "));

                const tdZ = document.createElement("td");
                tdZ.style.cssText = "vertical-align:top;padding:2px 0;text-align:right;"
                    + "color:#888;" + okraj;

                const pocetZ = document.createElement("span");
                pocetZ.style.cssText = "color:" + (kolik ? "#ddd" : "#666") + ";";
                pocetZ.textContent = kolik + " zemí";
                if (kolik) {
                    pocetZ.title = sk.kNalozeni.map(jm => {
                        const z = sk.zeme.filter(x => x.jmeno === jm)[0];
                        return (z && z.vez) ? (jm + " (" + z.vez + ")") : jm;
                    }).join(", ");
                }
                tdZ.appendChild(pocetZ);

                if (sk.hotove.length) {
                    tdZ.appendChild(document.createTextNode(" · "));
                    const hot = document.createElement("a");
                    hot.href = "#";
                    hot.setAttribute("data-akce", "hotove");
                    hot.style.cssText = "color:#888;text-decoration:underline dotted;"
                        + "cursor:pointer;";
                    hot.textContent = kusy(sk.hotove.length, "hotová", "hotové", "hotových");
                    hot.title = "Naloží " + sk.hotove.length + " hotových zemí do buňky "
                        + "KE KONTROLE (zakouzlené: " + sk.hotove.join(", ") + ")."
                        + "\nNekouzli na ně znovu — jen se podívej a buňku pak vyprázdni.";
                    hot.onclick = (ev) => {
                        ev.preventDefault();
                        ev.stopPropagation();
                        stav.davka = null;
                        stav.davkaHrace = null;
                        const n = nalozZeme(sk.hotove, stav.idx);
                        hlaska.style.display = "block";
                        hlaska.style.color = "#ffcc66";
                        hlaska.textContent = n
                            ? ("KONTROLA: naloženo " + n.pocet + " hotových zemí (" + sk.klic
                               + "). Tady už kouzlo prošlo — neposílej na ně další.")
                            : "Nenašel jsem herní buňku se zeměmi.";
                    };
                    tdZ.appendChild(hot);
                }

                const znacka = (pole, barva, a, b, c, bublina) => {
                    if (!pole.length) return;
                    tdZ.appendChild(document.createTextNode(" · "));
                    const sp = document.createElement("span");
                    sp.style.cssText = "color:" + barva + ";";
                    sp.textContent = kusy(pole.length, a, b, c);
                    sp.title = bublina + "\n\n" + pole.map(z => z.jmeno + ": "
                        + popisSeslani(z.zlute.length ? z.zlute : z.hozeno)).join("\n");
                    tdZ.appendChild(sp);
                };
                znacka(sk.zeme.filter(z => !z.hotovo && z.zlute.length), "#ffcc66",
                    "žlutá", "žluté", "žlutých",
                    "Jde tam žluté kouzlo od aliance — z kouzlení na hráče se na tu "
                    + "zem nekouzlí nic, a proto není v počtu výš.");
                znacka(sk.zeme.filter(z => z.odrazeno), "#ff8866",
                    "odražená", "odražené", "odražených",
                    "Odrazilo se. Zem v dávce ZŮSTÁVÁ (je v počtu výš) — odražené "
                    + "seslání není hotová práce.");

                tr.appendChild(tdM);
                tr.appendChild(tdZ);
                return tr;
            };

            const cenovaPaticka = (v) => {
                const vybrane = zemeVyberu(v);
                if (!vybrane.length) return document.createDocumentFragment();
                const S = window.DarkElfUtils.Spells;

                const pat = document.createElement("div");
                pat.style.cssText = "margin:3px 0 1px 0;padding-top:3px;color:#888;"
                    + "border-top:1px solid rgba(170,136,221,0.35);";
                pat.textContent = "vybráno " + vybrane.length + " zemí · ";

                NA_HRACE_KOUZLA.slice()
                    .sort((a, b) => ((S.LIST[a] || {}).cena || 0) - ((S.LIST[b] || {}).cena || 0))
                    .forEach((nazev, i) => {
                        if (i) pat.appendChild(document.createTextNode(" · "));
                        const zRoletky = cenaZRoletky(nazev);
                        const zaKus = (zRoletky == null)
                            ? ((S.LIST[nazev] || {}).cena || 0) : zRoletky;
                        const cena = zaKus * vybrane.length;
                        const mana = aktualniMana();

                        const a = document.createElement("a");
                        a.href = "#";
                        a.setAttribute("data-akce", "hrac-kouzlo");
                        a.style.cssText = "color:#ddd;text-decoration:underline dotted;"
                            + "cursor:pointer;";
                        a.textContent = S.zkratka(nazev) + " "
                            + (zRoletky == null ? "≈" : "") + cz(cena);
                        a.title = "Vybere " + nazev + " v K1…K5 a naloží těch "
                            + vybrane.length + " zemí. Pak už jen „Seslat na napsané země“."
                            + "\n" + cz(zaKus) + " za zem"
                            + (zRoletky == null ? " (ceník, BEZ tvé slevy)" : " po tvé slevě")
                            + (mana != null
                                ? ("\nMáš " + cz(mana) + " many, zbude " + cz(mana - cena))
                                : "");
                        a.onclick = (ev) => {
                            ev.preventDefault();
                            const r = pripravKouzleni(
                                { kouzlo: S.byName(nazev), nasobek: 1, zeme: vybrane }, stav.idx);

                            vykresli();
                            const h = document.getElementById("ml_hrace_hlaska");
                            if (!h) return;
                            h.style.display = "block";
                            h.style.color = (!r || r.chyba) ? "#ff8866" : "#88bb66";
                            h.textContent = !r
                                ? "Nenašel jsem herní formulář (roletky K1…K5)."
                                : (r.chyba ? r.chyba
                                    : ("Naloženo " + vybrane.length + " zemí a vybráno "
                                       + S.zkratka(nazev)
                                       + ". Zkontroluj a dej „Seslat na napsané země“."));
                        };
                        pat.appendChild(a);
                    });
                return pat;
            };

            const ramecekDavek = (v) => {
                const ram = document.createElement("div");

                ram.style.cssText = "margin:2px 0 4px 10px;padding:2px 4px;font-size:10px;"
                    + "border:1px solid #554477;border-radius:3px;"
                    + "background:rgba(119,85,170,0.10);";

                const lze = v.skupiny.filter(sk => sk.kNalozeni.length && !sk.doUtoku);
                if (lze.length > 1) {
                    const vse = document.createElement("a");
                    vse.href = "#";
                    vse.setAttribute("data-akce", "vse-hrace");
                    const vsechnyVybrane = !!stav.davkaHrace && stav.davkaHrace.hrac === v.jmeno
                        && lze.every(sk => jeVeVyberu(v.jmeno, sk.klic));
                    vse.style.cssText = "display:block;margin:1px 0 3px 0;color:#aa88dd;"
                        + "text-decoration:underline dotted;";
                    vse.textContent = vsechnyVybrane ? "✕ zrušit výběr" : "označit vše";
                    vse.title = vsechnyVybrane
                        ? "Vyprázdní výběr i herní buňku."
                        : "Naloží všechny dávky tohohle hráče naráz.";
                    vse.onclick = (ev) => {
                        ev.preventDefault();
                        stav.davka = null;
                        stav.davkaHrace = vsechnyVybrane
                            ? null
                            : { hrac: v.jmeno, klice: lze.map(sk => sk.klic) };
                        nalozVyber(v);
                    };
                    ram.appendChild(vse);
                }
                const tab = document.createElement("table");
                tab.style.cssText = "width:100%;border-collapse:collapse;table-layout:fixed;";
                v.skupiny.forEach((sk, i) => {

                    const jistaTed = (sk.jistota === "presna" && sk.mo != null);
                    const jistaMinula = i > 0
                        && v.skupiny[i - 1].jistota === "presna"
                        && v.skupiny[i - 1].mo != null;
                    const oddelit = !i ? false : (jistaMinula && !jistaTed ? "blok" : "tenky");
                    tab.appendChild(radekSkupiny(v, sk, oddelit));
                });
                ram.appendChild(tab);
                ram.appendChild(cenovaPaticka(v));
                return ram;
            };

            hraci.forEach(h => {
                const v = davkyProHrace(h, stav.zeme, stav.cast, stav.utoky);
                const rozbaleno = (stav.hracRozbalen === v.jmeno);

                const radek = document.createElement("div");
                radek.style.cssText = "margin-top:2px;";

                const a = document.createElement("a");
                a.href = "#";
                a.setAttribute("data-akce", "hrac");
                a.style.cssText = "text-decoration:none;color:#ddd;cursor:pointer;";
                a.textContent = (rozbaleno ? "▾ " : "▸ ") + v.jmeno;
                a.title = "Rozbalí jeho země po dávkách podle magické obrany."
                    + (v.poznamka ? ("\n\nPoznámka z listu: " + v.poznamka) : "")
                    + (v.mimo.length ? ("\n\nPod útokem (nekouzlí se): " + v.mimo.join(", ")) : "");
                a.onclick = (ev) => {
                    ev.preventDefault();
                    stav.hracRozbalen = rozbaleno ? null : v.jmeno;
                    vykresli();
                };
                radek.appendChild(a);

                const info = document.createElement("span");
                info.style.cssText = "color:#888;";
                info.textContent = " · " + v.naMape + (v.naMape === 1 ? " zem" : " zemí")
                    + (v.mimoNalezeno ? (" · " + v.mimoNalezeno + " pod útokem") : "");
                radek.appendChild(info);

                const souhrn = souhrnProHrace(v);
                if (souhrn) {
                    const sh = document.createElement("div");
                    sh.style.cssText = "margin-left:12px;color:#99cc88;";
                    sh.textContent = souhrn;
                    sh.title = "Přesně tohle se k hráči dopíše do listu.";
                    radek.appendChild(sh);
                }

                if (v.vListu !== v.naMape) {
                    const varovani = document.createElement("span");
                    varovani.style.cssText = "color:#ff8866;";
                    varovani.textContent = " ⚠ v listu " + v.vListu;
                    varovani.title = "V listu je " + v.vListu + " zemí, na mapě jich vidím "
                        + v.naMape + ".";
                    radek.appendChild(varovani);
                }

                blok.appendChild(radek);
                if (rozbaleno) blok.appendChild(ramecekDavek(v));
            });

            blok.appendChild(hlaska);
        }

        function nesediPoctyHracu() {
            const hraci = (stav.data && stav.data.hraci) || [];
            if (!hraci.length || !stav.zeme) return [];
            const out = [];
            hraci.forEach(h => {

                const v = davkyProHrace(h, stav.zeme, null);
                if (h.pocet !== v.naMape) {
                    out.push({ jmeno: v.jmeno, vListu: h.pocet, naMape: v.naMape });
                }
            });
            return out;
        }

        function vykresliSekce(kam, otazky) {
            otazky.forEach(o => {
                const d = document.createElement("div");
                d.style.cssText = "margin:3px 0;line-height:1.4;color:#ddd;";
                const jm = document.createElement("span");
                jm.style.cssText = "color:#ffcc66;margin-right:6px;";
                jm.textContent = "„" + o.text + "“";
                d.appendChild(jm);
                const pozn = document.createElement("span");
                pozn.style.cssText = "color:#777;";
                pozn.textContent = "ř. " + (o.radek || "?");
                d.appendChild(pozn);
                kam.appendChild(d);

                const ovl = document.createElement("div");
                ovl.style.cssText = "margin:0 0 7px 8px;padding-left:6px;color:#ddd;";

                const vyber = document.createElement("select");
                vyber.style.cssText = "font-size:11px;max-width:180px;border:1px solid #553311;"
                    + "background:#2a1a0a;color:#ddd;";
                vyber.setAttribute("data-akce", "sekce-kategorie");
                const prazdna = document.createElement("option");
                prazdna.value = "";
                prazdna.textContent = "— je to kategorie: vyber —";
                vyber.appendChild(prazdna);
                KAT_NA_VYBER.forEach(k => {
                    const op = document.createElement("option");
                    op.value = k; op.textContent = k;
                    vyber.appendChild(op);
                });
                vyber.onchange = () => {
                    if (!vyber.value) return;
                    stav.rozhodnuti[o.klic] = { typ: "kategorie", kat: vyber.value };
                    poRozhodnuti();
                };
                ovl.appendChild(vyber);

                const nebo = document.createElement("span");
                nebo.style.cssText = "color:#888;margin:0 6px;";
                nebo.textContent = "nebo";
                ovl.appendChild(nebo);

                const jeHrac = document.createElement("a");
                jeHrac.href = "#";
                jeHrac.textContent = "je to hráč";
                jeHrac.setAttribute("data-akce", "sekce-hrac");
                jeHrac.style.cssText = "color:#cc9944;text-decoration:none;";
                jeHrac.title = "Řádky pod tím nadpisem půjdou do výchozí priority "
                    + "a nadpis se do listu nevrátí — tak se to chovalo vždycky.";
                jeHrac.onclick = (ev) => {
                    ev.preventDefault();
                    stav.rozhodnuti[o.klic] = { typ: "hrac", jmeno: o.text };
                    poRozhodnuti();
                };
                ovl.appendChild(jeHrac);
                kam.appendChild(ovl);
            });
        }

        function vykresliNasobek(kam, otazky) {
            const S = window.DarkElfUtils.Spells;
            otazky.forEach(o => {
                const d = document.createElement("div");
                d.style.cssText = "margin:3px 0;line-height:1.4;color:#ddd;";
                const jm = document.createElement("span");
                jm.style.cssText = "color:#ffcc66;margin-right:6px;";
                jm.textContent = "„" + o.text + "“";
                d.appendChild(jm);
                const pozn = document.createElement("span");
                pozn.style.cssText = "color:#777;";
                pozn.textContent = o.popis + " · ř. " + (o.radek || "?");
                d.appendChild(pozn);
                kam.appendChild(d);

                const volby = document.createElement("div");
                volby.style.cssText = "margin:0 0 7px 8px;padding-left:6px;color:#ddd;";
                const pridej = (text, kouzla, titulek) => {
                    const a = document.createElement("a");
                    a.href = "#";
                    a.textContent = text;
                    a.title = titulek;
                    a.setAttribute("data-akce", "nasobek");
                    a.style.cssText = "text-decoration:none;color:#cc9944;margin-right:10px;";
                    a.onclick = (ev) => {
                        ev.preventDefault();
                        stav.rozhodnuti[o.klic] = { typ: "nasobek", kouzla: kouzla };
                        poRozhodnuti();
                    };
                    volby.appendChild(a);
                };
                o.kouzla.forEach(nazev => {
                    pridej("jen " + S.zkratka(nazev), [nazev],
                           nazev + " bude " + o.nasobek + "×, zbytek jednou.");
                });
                pridej("obojí", o.kouzla.slice(),
                       "Každé kouzlo ze štítku bude " + o.nasobek + "×.");
                kam.appendChild(volby);
            });
        }

        function vykresliHlidani(kam, otazky) {
            otazky.forEach(o => {
                const d = document.createElement("div");
                d.style.cssText = "margin:3px 0;line-height:1.4;color:#ddd;";
                d.textContent = o.stitek;
                const kde = document.createElement("span");
                kde.style.cssText = "color:#777;";
                kde.textContent = " · " + o.zeme.length + (o.zeme.length === 1 ? " zem" : " zemí");
                kde.title = o.zeme.join(", ");
                d.appendChild(kde);
                kam.appendChild(d);

                const volby = document.createElement("div");
                volby.style.cssText = "margin:0 0 7px 8px;padding-left:6px;color:#ddd;";
                const pridej = (text, jak, barva, titulek) => {
                    const a = document.createElement("a");
                    a.href = "#";
                    a.textContent = text;
                    a.title = titulek;
                    a.setAttribute("data-akce", "hlidat-" + jak);
                    a.style.cssText = "text-decoration:none;color:" + barva + ";";
                    a.onclick = (ev) => { ev.preventDefault(); rozhodniHlidani(o.klic, jak); };
                    volby.appendChild(a);
                };
                pridej("podle " + o.mo, "mo", "#ffcc66",
                       "Řádek se bude chovat jako obyčejný: MO se kontroluje proti mapě "
                       + "a slabý hod vrátí zem do plánu.");
                const nebo = document.createElement("span");
                nebo.style.cssText = "color:#888;margin:0 6px;";
                nebo.textContent = "nebo";
                volby.appendChild(nebo);
                pridej("podle SK (" + o.sk + ")", "sk", "#99cc88",
                       "MO se nekontroluje a slabý hod zůstane v „Pro jistotu překouzlit“. "
                       + "Tak se to chová i bez rozhodnutí.");
                kam.appendChild(volby);
            });

            const volby = nactiHlidani();
            const kolik = Object.keys(volby).length;
            if (!kolik) return;
            const zpet = document.createElement("a");
            zpet.href = "#";
            zpet.textContent = "↩ zeptat se znovu (" + kolik + " rozhodnuto dnes)";
            zpet.style.cssText = "color:#996655;text-decoration:none;font-size:10px;";
            zpet.setAttribute("data-akce", "hlidat-zapomen");
            zpet.onclick = (ev) => {
                ev.preventDefault();
                ulozHlidani({});
                zmenaDat();
                vykresli();
                ulozHotovy(zpetnyText.value);
                otevriOknoTed();
            };
            kam.appendChild(zpet);
        }

        function vykresliUtoky(kam, nalezy) {
            nalezy.forEach(n => {
                const d = document.createElement("div");
                d.style.cssText = "margin:1px 0;line-height:1.35;color:#ddd;";
                if (n.id != null) d.appendChild(odkazNaMapu(n.id));
                const t = document.createElement("span");
                t.textContent = n.zeme + " (" + n.jmeno + ") — útok " + cz(n.sila)
                    + (n.utocnik ? (" od " + n.utocnik) : "");
                t.title = "Jde na ni dobyvačný útok, ale mezi lomítky u hráče "
                    + n.jmeno + " není."
                    + "\n✓ ji tam dopíše — kouzlení na hráče ji pak přeskočí úplně"
                    + " a rozhodnutí odejde v listu i spoluhráčům."
                    + "\n✗ ji nechá v dávce Do útoku: hromadný výběr ji nesebere,"
                    + " ale kouzlit na ni schválně jde dál.";
                d.appendChild(t);
                kam.appendChild(sAkcemi(d,
                    () => {

                        const jm = normalizeText(n.zeme);
                        n.hrac.mimo = n.hrac.mimo || [];
                        if (!n.hrac.mimo.some(x => normalizeText(x) === jm)) {
                            n.hrac.mimo.push(n.zeme);
                        }
                        poOpraveVOkne();
                    },
                    "Dopíše " + n.zeme + " mezi lomítka u hráče " + n.jmeno + ".",
                    () => ignoruj("utok", n), "utok"));
            });
        }

        function vykresliDobyvani(kam, nalezy) {
            const zk = (k) => window.DarkElfUtils.Spells.zkratka(k);
            nalezy.forEach(n => {
                const d = document.createElement("div");
                d.style.cssText = "margin:1px 0;line-height:1.35;color:#ddd;";
                if (n.id != null) d.appendChild(odkazNaMapu(n.id));
                const t = document.createElement("span");
                t.textContent = n.zeme + " " + zk(n.kouzlo) + " — "
                    + ((n.duvod === "lomitka")
                        ? ("je v // u " + n.hrac)
                        : ("jde na ni útok " + cz(n.sila)
                           + (n.utocnik ? (" od " + n.utocnik) : "")));
                t.title = (n.duvod === "lomitka")
                    ? ("Zem je mezi lomítky u hráče " + n.hrac + ", takže se na ni útočí "
                       + "a po dobytí bude tvoje i s tím, co na ni teď sešleš.")
                    : ("Podle seznamu útoků na ni jde dobyvačný útok o síle " + cz(n.sila)
                       + (n.utocnik ? (" od " + n.utocnik) : "") + ", ale v `//` není."
                       + "\nKdyž je to testovací útok, u kterého nepočítáš s úspěchem, "
                       + "nech to být — červené kouzlo tam pak chceš.");
                d.appendChild(t);
                kam.appendChild(sAkcemi(d,
                    () => {
                        nahradKouzloNaZemi(n.radek, n.sekce, n.zeme, []);
                        poOpraveVOkne();
                    },
                    "Smaže " + n.zeme + " z toho řádku. Ostatní země řádku zůstanou.",
                    () => ignoruj("dobyvani", n), "dobyvani"));
            });
        }

        function vykresliNesediHraci(kam, nalezy) {
            nalezy.forEach(n => {
                const d = document.createElement("div");
                d.style.cssText = "margin:1px 0;line-height:1.35;color:#ddd;";
                d.textContent = n.jmeno + " — v listu " + n.vListu + " zemí, na mapě "
                    + n.naMape;
                kam.appendChild(sAkcemi(d, null, "", () => ignoruj("hrac", n), "hrac"));
            });
        }

        function klicDavky(sekNazev, klicRadku) { return sekNazev + "||" + klicRadku; }

        function sada(pole) {
            const m = {};
            (pole || []).forEach(x => { m[normalizeText(x)] = true; });
            return m;
        }

        function zbyvaZDavky(d, vBunce) {
            if (!d) return null;
            const nase = sada(d.zeme);

            if (!vBunce.every(z => nase[normalizeText(z)])) return null;

            const je = sada(vBunce);

            if (d.zemeMapa) {
                const naMape = sada(d.zemeMapa);
                d.zeme.forEach(z => { if (!naMape[normalizeText(z)]) je[normalizeText(z)] = true; });
            }
            return d.zeme.filter(z => je[normalizeText(z)]);
        }

        function naklikniRadek(r, klic) {

            stav.davkaHrace = null;
            const ta = document.getElementById("textAreaMagic");
            const d = stav.davka;
            const vBunce = ta ? parseLands(ta.value) : [];

            const zbylo = (!!d && !!ta && d.kouzlo === r.kouzlo.nazev
                           && d.nasobek === (r.nasobek || 1))
                ? zbyvaZDavky(d, vBunce) : null;

            if (!zbylo) {
                stav.davka = { kouzlo: r.kouzlo.nazev, nasobek: (r.nasobek || 1),
                               poradi: [klic], casti: {}, text: "" };
                stav.davka.casti[klic] = r.zeme.slice();
            } else {

                const drzi = sada(zbylo);
                d.poradi = d.poradi.filter(k => {
                    d.casti[k] = (d.casti[k] || []).filter(z => drzi[normalizeText(z)]);
                    if (d.casti[k].length) return true;
                    delete d.casti[k];
                    return false;
                });

                if (d.poradi.indexOf(klic) > -1) {
                    d.poradi.splice(d.poradi.indexOf(klic), 1);
                    delete d.casti[klic];
                } else {
                    d.poradi.push(klic);
                    d.casti[klic] = r.zeme.slice();
                }
            }

            const dav = stav.davka;
            const zeme = [];
            dav.poradi.forEach(k => (dav.casti[k] || []).forEach(z => {

                if (zeme.indexOf(z) === -1) zeme.push(z);
            }));

            if (!zeme.length) {
                stav.davka = null;
                return { prazdna: true, nalozeno: nalozZeme([], stav.idx) };
            }

            const v = pripravKouzleni({ kouzlo: r.kouzlo, nasobek: dav.nasobek, zeme: zeme },
                                      stav.idx);
            dav.text = ta ? ta.value : "";
            dav.zeme = zeme.slice();

            dav.zemeMapa = (v && v.mapa && v.mapa.zeme) ? v.mapa.zeme.slice() : null;
            return v;
        }

        function roletkaVsechKouzel(vybrane) {
            const sel = document.createElement("select");
            sel.style.cssText = "font-size:10px;background:#1a1008;color:#ddd;"
                + "border:1px solid #553311;max-width:140px;";
            if (!vybrane) {
                const o = document.createElement("option");
                o.value = ""; o.textContent = "— kouzlo —"; o.selected = true;
                sel.appendChild(o);
            }
            kouzlaDoRoletky().forEach(skupina => {
                const grp = document.createElement("optgroup");
                grp.label = skupina.kat;
                skupina.kouzla.forEach(nazev => {
                    const o = document.createElement("option");
                    o.value = nazev;

                    o.textContent = nazev;
                    if (nazev === vybrane) o.selected = true;
                    grp.appendChild(o);
                });
                sel.appendChild(grp);
            });
            return sel;
        }

        function zmenKouzloNavrhu(n, nazev) {
            const S = window.DarkElfUtils.Spells;
            const navrhy = stav.zFormulare || [];
            const info = S.LIST[nazev];
            if (!info) return;
            const stejne = navrhy.filter(x => x.skupina === n.skupina);
            const zeme = [];
            stejne.forEach(x => x.zeme.forEach(z => { if (zeme.indexOf(z) === -1) zeme.push(z); }));
            const k = { nazev: nazev, typ: info.typ, nasobek: n.nasobek || 1 };

            const nove = n.pevne
                ? [{ kouzlo: nazev, typ: info.typ, nasobek: k.nasobek, mo: n.mo,
                     pevne: true, zeme: zeme }]
                : navrhZFormulare([k], zeme, stav.idx);
            nove.forEach(x => { x.skupina = n.skupina; x.skmax = !!n.skmax; });
            const kde = navrhy.indexOf(stejne[0]);
            const zbytek = navrhy.filter(x => x.skupina !== n.skupina);
            zbytek.splice(kde, 0, ...nove);
            stav.zFormulare = zbytek;
            vykresli();
        }

        function vykresliZFormulare() {
            const navrhy = stav.zFormulare;
            const blok = document.createElement("div");

            blok.style.cssText = "margin:2px 0 6px 0;padding-bottom:4px;border-bottom:1px solid #553311;"
                + "max-width:100%;box-sizing:border-box;overflow-x:hidden;";

            const nadpis = document.createElement("div");
            nadpis.style.cssText = "color:#cc9944;";
            nadpis.textContent = "Z formuláře — přidat do ML:";
            blok.appendChild(nadpis);

            const radekKat = document.createElement("div");
            radekKat.style.cssText = "margin:2px 0;color:#999;";
            radekKat.appendChild(document.createTextNode("do kategorie "));
            const vyberKat = document.createElement("select");
            vyberKat.style.cssText = "font-size:10px;border:1px solid #553311;max-width:130px;" + ROLETKA_STYL;
            KAT_PEVNE.forEach(k => {
                const o = document.createElement("option");
                o.value = k; o.textContent = k;
                o.style.cssText = ROLETKA_STYL;
                if (k === KAT_VYCHOZI) o.selected = true;
                vyberKat.appendChild(o);
            });
            radekKat.appendChild(vyberKat);
            blok.appendChild(radekKat);

            const vyber = [];
            navrhy.forEach(n => {
                const r = document.createElement("div");
                r.style.cssText = "margin:1px 0;color:#bbb;";
                r.title = n.zeme.join(", ");

                const zaskrt = document.createElement("input");
                zaskrt.type = "checkbox";
                zaskrt.checked = (n.vybrano !== false);
                zaskrt.style.cssText = "vertical-align:middle;margin:0 3px 0 0;";
                zaskrt.onchange = () => { n.vybrano = zaskrt.checked; };
                r.appendChild(zaskrt);

                const volba = roletkaVsechKouzel(n.kouzlo);
                volba.setAttribute("data-akce", "zf-kouzlo");
                volba.style.maxWidth = "96px";
                volba.onchange = () => zmenKouzloNavrhu(n, volba.value);
                r.appendChild(volba);

                const t = document.createElement("span");
                t.textContent = (n.nasobek > 1 ? (" " + n.nasobek + "×") : "")
                    + " · " + n.zeme.length + (n.zeme.length === 1 ? " zem " : " zemí ");
                r.appendChild(t);

                const pole = document.createElement("input");
                pole.type = "text";
                pole.size = 5;

                pole.value = (n.moText != null) ? n.moText
                    : (String(n.mo || "").replace(/^MO/, "") + (n.skmax ? " max" : "")).trim();
                pole.title = "MO, která se zapíše do listu. Prázdné = bez MO (požadavek 0)."
                    + " Připiš „max\" nebo „top\" = SKmax (75 max).";
                pole.setAttribute("data-akce", "zf-mo");
                pole.style.cssText = "width:44px;font-size:10px;background:transparent;"
                    + "color:#ddd;border:1px solid #553311;";
                pole.oninput = () => { n.moText = pole.value; };
                r.appendChild(pole);

                vyber.push({ navrh: n, zaskrt: zaskrt, pole: pole });
                blok.appendChild(r);
            });

            const pridat = document.createElement("button");
            pridat.className = "butt_sml";
            pridat.textContent = "Přidat do ML";
            pridat.style.cssText = "margin:4px 4px 0 0;padding:3px 10px;cursor:pointer;";
            pridat.onclick = (e) => {
                e.preventDefault();
                if (!stav.data) {
                    stav.data = { hlavicka: null, nejista: [], nezarazeno: [], hraci: [],
                                  sekce: [{ nazev: "", radky: [] }] };
                }

                if (vyber.some(v => v.zaskrt.checked && !v.navrh.kouzlo)) {
                    chybaKouzla.textContent = "Vyber u řádku kouzlo.";
                    return;
                }
                const kat = vyberKat.value;
                const cil = stav.data.sekce[0] || (stav.data.sekce[0] = { nazev: "", radky: [] });
                vyber.forEach(v => {
                    if (!v.zaskrt.checked) return;
                    const zadano = ctiPoleMO(v.pole.value);
                    cil.radky.push({
                        kouzlo: window.DarkElfUtils.Spells.byName(v.navrh.kouzlo),
                        mo: zadano.mo,
                        poznamka: "", kat: kat, nasobek: v.navrh.nasobek, prio: false,
                        skmax: zadano.skmax,
                        zeme: v.navrh.zeme.slice()
                    });
                });
                zmenaDat();
                stav.zFormulare = null;
                vykresli();
                ulozHotovy(zpetnyText.value);
            };
            blok.appendChild(pridat);

            const chybaKouzla = document.createElement("span");
            chybaKouzla.style.cssText = "color:#ff8866;margin-left:6px;";
            blok.appendChild(chybaKouzla);

            const zrusit = document.createElement("a");
            zrusit.href = "#";
            zrusit.textContent = "zrušit";
            zrusit.style.cssText = "color:#996655;text-decoration:none;font-size:10px;";
            zrusit.onclick = (ev) => { ev.preventDefault(); stav.zFormulare = null; vykresli(); };
            blok.appendChild(zrusit);

            vystup.appendChild(blok);
        }

        function vykresliRucniMO() {
            const rucni = stav.rucni;
            const S = window.DarkElfUtils.Spells;
            const blok = document.createElement("div");
            blok.style.cssText = "margin:2px 0 4px 6px;padding:4px 6px;"
                + "border-left:2px solid #cc9944;background:rgba(204,153,68,0.07);";

            function prekresliPoUprave() {
                vykresli();
                ulozHotovy(zpetnyText.value);
            }

            (rucni.smazane || []).forEach((sm, i) => {
                const d = document.createElement("div");
                d.style.cssText = "color:#ff8866;margin:1px 0;";
                const t = document.createElement("span");
                t.textContent = "smazáno: " + sm.jmeno + " ";
                d.appendChild(t);
                const zpet = document.createElement("a");
                zpet.href = "#";
                zpet.textContent = "vrátit";
                zpet.style.cssText = "color:#cc9944;text-decoration:underline dotted;";
                zpet.onclick = (ev) => {
                    ev.preventDefault();
                    sm.sekce.radky.push(radekProZem(sm, sm.jmeno));
                    sm.sekce.radky = slucRadky(sm.sekce.radky);
                    rucni.smazane.splice(i, 1);
                    if (rucni.zeme.indexOf(sm.jmeno) === -1) rucni.zeme.push(sm.jmeno);
                    prekresliPoUprave();
                };
                d.appendChild(zpet);
                blok.appendChild(d);
            });

            const radekKouzla = document.createElement("div");
            radekKouzla.style.cssText = "margin:2px 0;color:#bbb;";
            const popisekK = document.createElement("span");
            popisekK.textContent = "kouzlo ";
            radekKouzla.appendChild(popisekK);

            const volbaKouzla = roletkaVsechKouzel(rucni.kouzlo.nazev);
            volbaKouzla.setAttribute("data-akce", "volba-kouzla");
            radekKouzla.appendChild(volbaKouzla);

            const popisekN = document.createElement("span");
            popisekN.textContent = " seslání ";
            radekKouzla.appendChild(popisekN);

            const obal = document.createElement("span");
            obal.style.cssText = "display:inline-block;vertical-align:middle;margin-left:2px;";
            const poleNasobek = document.createElement("input");
            poleNasobek.type = "number";
            poleNasobek.min = "1";
            poleNasobek.value = String(rucni.nasobek || 1);
            poleNasobek.title = "Kolikrát se má kouzlo seslat na každou z těch zemí.";
            poleNasobek.onfocus = () => poleNasobek.select();
            poleNasobek.style.cssText = "width:20px;font-size:10px;background:rgba(0,0,0,0.5);"
                + "color:#FFF;border:1px solid #555;text-align:center;padding:0;display:block;";
            obal.appendChild(poleNasobek);

            const sipky = document.createElement("div");
            sipky.style.cssText = "font-size:13px;font-weight:bold;line-height:10px;margin-top:2px;"
                + "display:flex;justify-content:space-between;user-select:none;";
            const cislo = () => (parseInt(poleNasobek.value, 10) || 1);
            const dolu = document.createElement("span");
            dolu.textContent = "−";
            dolu.style.cssText = "cursor:pointer;color:#ffaaaa;";
            dolu.onclick = () => { poleNasobek.value = String(Math.max(1, cislo() - 1)); };
            const nahoru = document.createElement("span");
            nahoru.textContent = "+";
            nahoru.style.cssText = "cursor:pointer;color:#aaffaa;";
            nahoru.onclick = () => { poleNasobek.value = String(cislo() + 1); };
            sipky.appendChild(dolu);
            sipky.appendChild(nahoru);
            obal.appendChild(sipky);
            radekKouzla.appendChild(obal);

            const krat = document.createElement("span");
            krat.textContent = "×";
            krat.style.cssText = "vertical-align:middle;margin-left:2px;";
            radekKouzla.appendChild(krat);
            blok.appendChild(radekKouzla);

            const vyber = [];
            rucni.zeme.forEach(jmeno => {
                const z = stav.idx ? stav.idx[normalizeText(jmeno)] : null;
                const r = document.createElement("div");
                r.style.cssText = "margin:1px 0;color:#bbb;";

                const zaskrt = document.createElement("input");
                zaskrt.type = "checkbox";
                zaskrt.style.cssText = "vertical-align:middle;margin:0 3px 0 0;";
                zaskrt.setAttribute("data-akce", "zem-vyber");
                zaskrt.onchange = () => obnovPopisky();
                r.appendChild(zaskrt);

                if (z && z.id != null) r.appendChild(odkazNaMapu(z.id));
                const t = document.createElement("span");
                t.textContent = jmeno + " ";
                r.appendChild(t);

                const pole = document.createElement("input");
                pole.type = "text";
                pole.size = 3;
                pole.placeholder = (rucni.mo || "MO0").replace(/^MO/, "");
                pole.title = "Vlastní MO — číslo. Plus na konci (5+) znamená aspoň 5."
                    + " „max\" nebo „top\" = SKmax (i samotné, nebo 75 max). Prázdné = nechat být.";
                pole.setAttribute("data-akce", "mo-zeme");
                pole.style.cssText = "width:26px;font-size:10px;margin-left:3px;"
                    + "background:transparent;color:#ddd;border:1px solid #553311;";

                pole.oninput = () => {
                    if (pole.value.trim()) { zaskrt.checked = true; obnovPopisky(); }
                };
                r.appendChild(pole);

                const krizek = document.createElement("a");
                krizek.href = "#";
                krizek.textContent = "✕";
                krizek.title = "Odebrat zem z listu (půjde vrátit, dokud je editor otevřený)";
                krizek.style.cssText = "color:#ff8866;margin-left:6px;text-decoration:none;";
                krizek.onclick = (ev) => {
                    ev.preventDefault();
                    const kde = najdiRadekZeme(stav.data, rucni.kouzlo.nazev, jmeno);
                    if (!kde) return;
                    rucni.smazane = rucni.smazane || [];

                    const zav = (kde.radek.moZeme || {})[normalizeText(jmeno)];
                    rucni.smazane.push({
                        jmeno: jmeno, kouzlo: kde.radek.kouzlo, mo: kde.radek.mo,
                        poznamka: kde.radek.poznamka, kat: kde.radek.kat,
                        nasobek: kde.radek.nasobek, prio: kde.radek.prio,
                        skmax: !!kde.radek.skmax, skMin: kde.radek.skMin || 0,
                        neu: !!kde.radek.neu, ent: !!kde.radek.ent,
                        moZeme: zav ? { [normalizeText(jmeno)]: zav } : {},
                        sekce: kde.sekce });
                    presunZeme([{ zeme: jmeno, radek: kde.radek, sekce: kde.sekce, smazat: true }]);
                    zmenaDat();
                    rucni.zeme = rucni.zeme.filter(x => x !== jmeno);
                    prekresliPoUprave();
                };
                r.appendChild(krizek);

                vyber.push({ zeme: jmeno, zaskrt: zaskrt, pole: pole });
                blok.appendChild(r);
            });

            function ktereZeme() {
                const oznacene = vyber.filter(v => v.zaskrt.checked).map(v => v.zeme);
                return oznacene.length ? oznacene : vyber.map(v => v.zeme);
            }

            const tlacZmena = document.createElement("button");
            tlacZmena.className = "butt_sml";
            tlacZmena.setAttribute("data-akce", "pouzit");
            tlacZmena.title = "Přepíše kouzlo i počet seslání a zároveň MO (a max = SKmax) "
                + "u zemí, kde je políčko vyplněné. Bez zaškrtnutí platí změna kouzla "
                + "pro celý řádek.";
            tlacZmena.style.cssText = "margin:4px 4px 2px 0;padding:3px 8px;cursor:pointer;";

            function obnovPopisky() {
                const kolik = vyber.filter(v => v.zaskrt.checked).length;
                tlacZmena.textContent = "Použít " + (kolik ? ("u " + kolik + " zemí") : "u celého řádku");
            }
            obnovPopisky();

            tlacZmena.onclick = (ev) => {
                ev.preventDefault();

                const nalezy = [], sMax = [];
                vyber.forEach(v => {
                    if (!v.zaskrt.checked) return;
                    const zadano = ctiPoleMO(v.pole.value);
                    if (zadano.prazdne || !zadano.platne) return;
                    if (zadano.skmax) sMax.push(v.zeme);
                    if (!zadano.mo) return;
                    const kde = najdiRadekZeme(stav.data, rucni.kouzlo.nazev, v.zeme);
                    if (!kde) return;
                    nalezy.push({ zeme: v.zeme, radek: kde.radek, sekce: kde.sekce,
                                  navrh: zadano.mo });
                });
                if (nalezy.length) opravMO(nalezy);
                const maxZmeny = [];
                sMax.forEach(jmeno => {
                    const kde = najdiRadekZeme(stav.data, rucni.kouzlo.nazev, jmeno);
                    if (!kde || kde.radek.skmax) return;
                    maxZmeny.push({ zeme: jmeno, radek: kde.radek, sekce: kde.sekce, skmax: true });
                });
                if (maxZmeny.length) presunZeme(maxZmeny);

                const noveKouzlo = S.byName(volbaKouzla.value);
                const cislo = parseInt(poleNasobek.value, 10);
                const novyNasobek = (cislo > 0) ? cislo : 1;
                const zmeny = [];
                ktereZeme().forEach(jmeno => {
                    const kde = najdiRadekZeme(stav.data, rucni.kouzlo.nazev, jmeno);
                    if (!kde) return;

                    if ((!noveKouzlo || noveKouzlo.nazev === kde.radek.kouzlo.nazev)
                        && novyNasobek === (kde.radek.nasobek || 1)) return;
                    zmeny.push({ zeme: jmeno, radek: kde.radek, sekce: kde.sekce,
                                 kouzlo: noveKouzlo || kde.radek.kouzlo, nasobek: novyNasobek });
                });
                if (zmeny.length) presunZeme(zmeny);

                if (!nalezy.length && !maxZmeny.length && !zmeny.length) return;
                zmenaDat();
                stav.rucni = null;
                prekresliPoUprave();
            };
            blok.appendChild(tlacZmena);
            return blok;
        }

        let overuji = false;
        async function uzZakouzleno(r) {
            if (overuji) return true;
            if (!stav.data || !stav.idx) return false;
            overuji = true;
            stavKouzleni.style.display = "block";
            stavKouzleni.textContent = "Ověřuju, co je mezitím zakouzlené…";
            let cast = null;
            try { cast = await window.DarkElfUtils.SpellsCastAPI.fetch(true); }
            catch (e) { cast = null; }
            finally { overuji = false; }
            if (!cast || cast.stara) {
                stavKouzleni.textContent = "⚠ Alianční kouzla se nepodařilo ověřit, nakládám podle posledního stavu.";
                return false;
            }
            stav.cast = cast;
            stav.mojeSK = mojeSKZeSeznamu(cast, stav.hlavicka);
            presunHotove();
            stavKouzleni.textContent = "";
            if (!stav.presunuto.length) return false;
            const vRadku = {};
            r.zeme.forEach(j => { vRadku[normalizeText(j)] = true; });
            const tyhle = stav.presunuto.filter(n => vRadku[normalizeText(n.zeme)]
                && n.radek && n.radek.kouzlo && r.kouzlo && n.radek.kouzlo.nazev === r.kouzlo.nazev);
            vykresli();
            ulozHotovy(zpetnyText.value);
            if (!tyhle.length) return false;
            stavKouzleni.style.display = "block";
            stavKouzleni.textContent = "Mezitím zakouzleno: "
                + tyhle.map(n => n.zeme + (n.kouzlic ? " (" + n.kouzlic + ")" : "")).join(", ")
                + ". Přesunul jsem to a nic nenaložil, klikni znovu na to, co zbylo.";
            return true;
        }

        function mojeRasa() {
            return stav.rasa ? stav.rasa.cz : null;
        }

        function popisStarychDat() {
            if (stav.mapaCizi) return "Mapa je ještě předchozího účtu, nové se nepodařilo načíst.";
            if (stav.cast && stav.cast.stara) {
                const d = stav.cast.cas ? new Date(stav.cast.cas) : null;
                const kdy = d ? (d.getHours() + ":" + String(d.getMinutes()).padStart(2, "0")) : "dřívějška";
                return "Alianční kouzla se nenačetla, ukazuju stav z " + kdy + ".";
            }
            return null;
        }

        function vykresliAliancni(kam) {
            const blok = document.createElement("div");
            blok.style.cssText = "margin-top:6px;padding-top:4px;border-top:1px solid #553311;";

            const radek = (barva) => {
                const d = document.createElement("div");
                d.style.cssText = "margin:1px 0;line-height:1.35;color:" + barva + ";";
                return d;
            };

            const sila = stav.idxId
                ? kontrolaSily(stav.cast, stav.idxId, moZeListu(stav.data, stav.idx))
                : null;
            const vListu = idsZListu(stav.data, stav.idx);

            const ign = nactiIgnor();
            const bez = (druh, pole) => pole.filter(n => !ign[klicNalezu(druh, n)]);
            const dupl = bez("dupl", duplicityVAlianci(stav.cast).filter(x => vListu[x.id]));
            const neprosle = (stav.idx && stav.data)
                ? bez("neprosle", neprosleVPlanu(stav.data, stav.cast, stav.idx,
                                                 nactiHlidani())) : [];

            const osy = (stav.idx && stav.data)
                ? bez("osy", slucOsy(kontrolaOs(stav.data, stav.cast, stav.idx)
                                     .filter(n => n.druh !== "konflikt"))) : [];
            const zak = (stav.idx && stav.data)
                ? kontrolaZakouzleno(stav.data, stav.cast, stav.idx)
                : { nalezy: [], potvrzeno: 0, celkem: 0 };
            const vZakouzleno = bez("zak", zak.nalezy);

            const hlavicka = document.createElement("div");
            hlavicka.style.cssText = "color:#777;";
            const doBubliny = [];
            doBubliny.push("Zdroj: Alianční kouzla (spells_list.asp). Číslo za kouzlem je síla seslání.");
            if (sila) {
                doBubliny.push("Projde: " + sila.projde);
                if (sila.odrazi.length) {
                    doBubliny.push("Odrazí se (" + sila.odrazi.length + "):" + "\n"
                        + sila.odrazi.map(x => "  " + x.zeme + " " + window.DarkElfUtils.Spells.zkratka(x.kouzlo)
                                               + " síla " + x.sila + " vs MO " + x.mo).join("\n"));
                }
                if (sila.nejiste.length) {
                    doBubliny.push("Nejisté (" + sila.nejiste.length + "):" + "\n"
                        + sila.nejiste.map(x => "  " + x.zeme + " — " + x.popis).join("\n"));
                }
                if (sila.neznameZeme.length) {
                    doBubliny.push("Na mapě neznám " + sila.neznameZeme.length
                        + " cílových zemí (cizí liga?).");
                }
            }
            const clenove = souhrnClenu(stav.cast);
            if (clenove.length) {
                const zbyvaCelkem = clenove.reduce((soucet, c) => soucet + c.zbyva, 0);
                doBubliny.push("Aliance (" + clenove.length + "), zbývá celkem "
                    + zbyvaCelkem + " kouzel:" + "\n"
                    + clenove.map(c => "  " + c.jmeno + " · SK " + c.silaMin + "–" + c.silaMax
                                       + " · zbývá " + c.zbyva).join("\n"));
            }

            hlavicka.title = doBubliny.join("\n" + "\n");
            hlavicka.textContent = "Aliance: " + ((stav.cast.kouzla || []).length) + " seslání";
            blok.appendChild(hlavicka);

            if (neprosle.length) {
                const nadpis = radek("#ff8866");
                nadpis.title = "Buď síla nesplnila MO napsanou v listu, nebo podle mapy "
                    + "se kouzlo odrazilo. Země zůstávají v plánu — sešli je znovu.";
                nadpis.textContent = "Neprošlo, zůstává v plánu (" + neprosle.length + "):";
                blok.appendChild(nadpis);

                neprosle.forEach(n => {

                    const protiCemu = (n.duvod === "mapa") ? n.mapa : n.pozadavek;
                    const d = radek("#ff8866");

                    d.title = n.skMin
                        ? ("list chce sílu aspoň " + n.skMin + ", sesláno " + n.sila
                           + " · seslal " + n.kouzlic)
                        : (n.duvod === "pocet")
                        ? ("list žádá " + n.potreba + "× — prošlo " + n.pocet
                           + ". Slabá seslání se nepočítají, MO z listu je " + n.pozadavek + ".")
                        : (n.duvod === "mapa")
                        ? ("síla " + n.sila + " nestačí na MO " + n.mapa + " podle mapy"
                           + " (v listu je požadavek MO" + n.pozadavek + ") · seslal " + n.kouzlic)
                        : ("síla " + n.sila + " ≤ požadavek MO" + n.pozadavek
                           + " z listu · seslal " + n.kouzlic);
                    if (n.id != null) d.appendChild(odkazNaMapu(n.id));
                    const t = document.createElement("span");
                    t.textContent = n.zeme + " " + window.DarkElfUtils.Spells.zkratka(n.kouzlo)
                        + (n.skMin
                            ? (" — síla " + n.sila + ", chce SK" + n.skMin + "+")
                            : (n.duvod === "pocet")
                            ? (" — sesláno " + n.pocet + "× z " + n.potreba + "×")
                            : (" — síla " + n.sila + " na MO" + protiCemu
                               + (n.duvod === "mapa" ? " (mapa)" : "")));
                    d.appendChild(t);

                    blok.appendChild(sAkcemi(d, null, null, () => ignoruj("neprosle", n)));
                });
            }

            if (osy.length) {
                const nadpis = radek("#cc9944");
                nadpis.title = "Spoko/nespo, počasí/krupky a klima/vír posouvají zem po třech "
                    + "škálách (porodnost, zlato, mana). Každá má tři stupně, takže se nasytí. "
                    + "Co na zem už letí od aliance, se odečítá od toho, co si vyžádal list.";
                nadpis.textContent = "Škály — sesílat jinak (" + osy.length + "):";
                blok.appendChild(nadpis);

                const nahradyVidene = {};
                osy.forEach(n => {
                    const zkr = window.DarkElfUtils.Spells.zkratka(n.kouzlo);
                    const d = radek("#cc9944");

                    let co;
                    if (n.druh === "mene") {

                        const ceka = n.ceka || (n.radek && n.radek.nasobek) || 1;
                        co = "stačí " + (n.vlastni ? "ještě " : "") + Math.abs(n.zbyva)
                            + "× místo " + ceka + "×";
                    } else {
                        co = "netřeba";
                    }

                    const vsech = Object.keys(
                        window.DarkElfUtils.Spells.kroky(n.kouzlo) || {}).length;
                    const osyNalezu = n.osy || [n.osa];
                    const kterych = (osyNalezu.length < vsech)
                        ? (" (" + osyNalezu.join(", ") + ")") : "";

                    d.title = n.popis + " · osa " + osyNalezu.join(", ")
                        + " · list chce " + n.pozadovano
                        + (n.dodano != null ? (", už letí " + n.dodano) : "");
                    if (n.id != null) d.appendChild(odkazNaMapu(n.id));
                    const t = document.createElement("span");
                    t.textContent = n.zeme + " " + zkr + " — " + co + kterych;
                    d.appendChild(t);
                    blok.appendChild(sAkcemi(d, null, null, () => ignoruj("osy", n)));

                    const klicNahrady = n.zeme + "|" + (n.radek ? stitekRadku(n.radek) : "");
                    if (nahradyVidene[klicNahrady] || !n.radek || !n.sekce) return;
                    nahradyVidene[klicNahrady] = true;
                    const zb = zbyvaKrokuNaOsach(n.radek, n.zeme, stav.cast, stav.idx);
                    if (!zb) return;

                    const moznosti = zb.vlastni ? [] : nahradniKouzla(n.radek, zb, cenaZRoletky);

                    const zbyvaMax = Math.max.apply(null, Object.keys(zb.osy).map(o => zb.osy[o]));
                    const nasobekRadku = n.radek.nasobek || 1;

                    const cilovyNasobek = zb.vlastni + zb.seslani;

                    const lzeZmensit = !moznosti.length && cilovyNasobek >= 1
                        && cilovyNasobek < nasobekRadku && (zbyvaMax > 0 || zb.vlastni > 0);

                    const lzeSmazat = zbyvaMax === 0 && !zb.vlastni;
                    if (!moznosti.length && !lzeZmensit && !lzeSmazat) return;

                    const S = window.DarkElfUtils.Spells;
                    const nazevKouzel = (kouzla) => kouzla
                        .map(k => (k.nasobek > 1 ? k.nasobek + "×" : "") + S.zkratka(k.nazev)).join(" + ");
                    const puvodni = (nasobekRadku > 1 ? nasobekRadku + "×" : "") + zkr;

                    const v = radek("#bbbbbb");
                    v.style.marginLeft = "14px";
                    const chybi = Object.keys(zb.osy).filter(o => zb.osy[o] > 0)
                        .map(o => o + " " + zb.osy[o]).join(", ");
                    v.appendChild(document.createTextNode(chybi
                        ? ("zbývá " + chybi + " · místo " + puvodni + ": ")
                        : ("všechno už letí · " + puvodni + ": ")));
                    const odkaz = (text, titulek, akce, naKlik) => {
                        const a = document.createElement("a");
                        a.href = "#";
                        a.textContent = text;
                        a.title = titulek;
                        a.setAttribute("data-akce", akce);
                        a.style.cssText = "color:#ffcc66;text-decoration:underline dotted;cursor:pointer;";
                        a.onclick = (ev) => { ev.preventDefault(); ev.stopPropagation(); naKlik(); };
                        return a;
                    };
                    let prvni = true;
                    const oddel = () => {
                        if (!prvni) v.appendChild(document.createTextNode(" · "));
                        prvni = false;
                    };
                    moznosti.forEach(m => {
                        oddel();
                        v.appendChild(odkaz(nazevKouzel(m.kouzla)
                            + " (" + (m.presna ? "" : "≈") + m.cena + ")",
                            "V listu u " + n.zeme + " nahradí " + puvodni + " tímhle. MO, priorita i SK zůstanou.",
                            "skala-nahrada", () => {
                                nahradKouzloNaZemi(n.radek, n.sekce, n.zeme, m.kouzla);
                                poOpraveVOkne();
                            }));
                    });
                    if (lzeSmazat) {
                        oddel();
                        v.appendChild(odkaz("smazat zem",
                            n.zeme + " z řádku zmizí — na zem letí všechno, co řádek chtěl. "
                            + "Ostatní země řádku zůstanou.", "skala-smazat", () => {
                                nahradKouzloNaZemi(n.radek, n.sekce, n.zeme, []);
                                poOpraveVOkne();
                            }));
                    }
                    if (lzeZmensit) {
                        oddel();
                        v.appendChild(odkaz("zmenšit na " + cilovyNasobek + "×" + zkr,
                            "V listu u " + n.zeme + " sníží počet seslání. MO, priorita i SK zůstanou.",
                            "skala-zmensit", () => {
                                nahradKouzloNaZemi(n.radek, n.sekce, n.zeme,
                                    [{ nazev: n.radek.kouzlo.nazev, nasobek: cilovyNasobek }]);
                                poOpraveVOkne();
                            }));
                    }
                    oddel();
                    v.appendChild(odkaz("nechat " + puvodni,
                        "Nechat, jak je v listu. Hláška se schová do půlnoci.", "skala-nechat", () => {
                            const k = nactiIgnor();
                            osy.filter(x => x.zeme === n.zeme && x.radek === n.radek)
                               .forEach(x => { k[klicNalezu("osy", x)] = true; });
                            ulozIgnor(k);
                            vykresli();
                            otevriOknoTed();
                        }));
                    blok.appendChild(v);
                });
            }

            if (vZakouzleno.length) {
                const nadpis = radek("#ff8866");
                nadpis.title = "Země ze sekce Zakouzleno, které buď v aliančním seznamu nejsou "
                    + "(nesesílalo se), nebo nesplnily MO napsanou v listu. MO z mapy se tu "
                    + "schválně neřeší — na zakouzlené zemi je věž cizí starost.";
                nadpis.textContent = "V Zakouzleno, ale nesedí (" + vZakouzleno.length + "):";
                blok.appendChild(sVse(nadpis, vZakouzleno.length,
                    "Vrátit všech " + vZakouzleno.length + " zemí ze Zakouzleno zpátky do plánu",
                    () => { presunKategorii(vZakouzleno); poOpraveVOkne(); }, "zak-vse"));

                if (jeCiziList(zak)) {
                    const vysvetleni = radek("#cc9944");
                    vysvetleni.textContent = "…ani jedno seslání nesedí — je ten list z téhle ligy "
                        + "a z tohohle kola?";
                    blok.appendChild(vysvetleni);
                }

                vZakouzleno.forEach(n => {
                    const d = radek("#ff8866");
                    d.title = (n.duvod === "chybi")
                        ? ("V aliančním seznamu tahle zem s tímhle kouzlem není — nesesílalo se. "
                           + "Typicky když došla mana uprostřed dávky: hra sešle jen část zemí "
                           + "a neřekne, které vynechala.")
                        : (n.duvod === "pocet")
                        ? ("Řádek žádá " + n.potreba + "× a visí pod Zakouzleno, ale prošlo jen "
                           + n.pocet + ". Slabá seslání se nepočítají.")
                        : ("síla " + n.sila + " ≤ požadavek MO" + n.pozadavek
                           + " z listu · seslal " + n.kouzlic);
                    if (n.id != null) d.appendChild(odkazNaMapu(n.id));
                    const t = document.createElement("span");
                    t.textContent = n.zeme + " " + window.DarkElfUtils.Spells.zkratka(n.kouzlo)
                        + " — " + ((n.duvod === "chybi")
                            ? "v aliančním seznamu není"
                            : (n.duvod === "pocet")
                            ? ("sesláno " + n.pocet + "× z " + n.potreba + "×")
                            : ("síla " + n.sila + " na MO" + n.pozadavek + " → sesláno slabě"));
                    d.appendChild(t);
                    blok.appendChild(sAkcemi(d,
                        () => { presunKategorii([n]); poOpraveVOkne(); },
                        "Vrátit tuhle zem ze Zakouzleno zpátky do plánu. Jméno kouzlícího se "
                            + "přitom ztratí — mimo Zakouzleno se v listu nedrží.",
                        () => ignoruj("zak", n), "zak"));
                });

            }

            if (stav.presunuto && stav.presunuto.length) {
                const doZak = stav.presunuto.filter(x => x.kam === KAT_ZAKOUZLENO);
                const doJist = stav.presunuto.filter(x => x.kam === KAT_JISTOTA);
                const d = radek("#99aa88");
                d.title = stav.presunuto.map(x => x.zeme + " — " + x.popis
                                                  + " (seslal " + x.kouzlic + ")").join("\n");
                d.textContent = "Přesunuto: " + doZak.length + " do Zakouzleno"
                    + (doJist.length ? (" · " + doJist.length + " pro jistotu") : "");
                blok.appendChild(d);
            }

            if (dupl.length) {
                const d = radek("#cc9944");
                d.title = "Stejné kouzlo na tutéž zem od víc lidí. U nespo to může být záměr (skládá se).";
                d.textContent = "Poslali totéž (" + dupl.length + "):";
                blok.appendChild(d);
                dupl.forEach(x => {
                    const r = radek("#cc9944");
                    if (x.id != null) r.appendChild(odkazNaMapu(x.id));
                    const t = document.createElement("span");
                    t.textContent = x.zeme + " " + window.DarkElfUtils.Spells.zkratka(x.kouzlo)
                        + " — " + x.kdo.join(", ");
                    r.appendChild(t);
                    blok.appendChild(sAkcemi(r, null, null, () => ignoruj("dupl", x)));
                });
            }

            kam.appendChild(blok);
        }

        function sVlastniMO(nalez, hodnota) {
            const m = String(hodnota || "").trim().match(/^(?:mo\s*)?(\d+)(\+)?$/i);
            if (m) nalez.navrh = "MO" + m[1] + (m[2] || "");
            return nalez;
        }

        function mapaProMO() {
            let nalezena = null;
            vsechnyRamy().forEach(w => { try { if (w.deMlMapa && w.deMlMapa.kontrola) nalezena = w.deMlMapa; } catch (e) { } });
            return nalezena;
        }

        const nevyrizeneMO = () => {
            if (!stav.data || !stav.idx) return [];
            const ign = nactiIgnor();
            return kontrolaMO(stav.data, stav.idx, undefined, nactiHlidani()).nesedi.filter(n => !ign[klicNalezu("mo", n)]);
        };

        const klicProMapu = n => klicNalezu("mo", n) + "|" + stitekRadku(n.radek);
        const vyridMO = (klice, jak) => {
            jak(nevyrizeneMO().filter(n => klice.indexOf(klicProMapu(n)) > -1));
            zmenaDat();
            vykresli();
            ulozHotovy(zpetnyText.value);
        };
        window.deKontrolaMO = {
            skupiny: () => skupinyMO(nevyrizeneMO()).map(g => ({ klic: g.klic, barva: g.barva, kouzlo: g.kouzlo, kat: g.kat, zListu: g.zListu, proc: g.proc,
                zeme: g.nalezy.map(n => ({ klic: klicProMapu(n), id: n.id, zeme: n.zeme, navrh: n.navrh.replace(/^MO/, "") })) })),
            prepsat: (klice, hodnota) => vyridMO(klice, nalezy => opravMO(nalezy.map(n => sVlastniMO(n, hodnota)))),
            nechat: (klice) => vyridMO(klice, nalezy => {
                const ig = nactiIgnor();
                nalezy.forEach(n => { ig[klicNalezu("mo", n)] = true; });
                ulozIgnor(ig);
            }),
            okno: () => otevriOknoTed()
        };

        function vykresliKontroluMO(kam) {
            const k = kontrolaMO(stav.data, stav.idx, undefined, nactiHlidani());

            const blok = document.createElement("div");
            blok.style.cssText = "margin-top:6px;padding-top:4px;border-top:1px solid #553311;";

            const ign = nactiIgnor();
            const nesedi = k.nesedi.filter(n => !ign[klicNalezu("mo", n)]);
            const ignorovano = k.nesedi.length - nesedi.length;
            const pole = [];

            const shrnuti = document.createElement("div");
            shrnuti.style.cssText = "color:#999;";
            shrnuti.textContent = "Kontrola MO: " + k.ok + " sedí"
                + (nesedi.length ? " · " + nesedi.length + " NESEDÍ" : "")
                + (ignorovano ? " · " + ignorovano + " ignorováno" : "")
                + (k.neovereno.length ? " · " + k.neovereno.length + " nelze ověřit" : "")
                + (k.neznameZeme.length ? " · " + k.neznameZeme.length + " zemí neznám" : "");
            const skupiny = skupinyMO(nesedi);
            blok.appendChild(sVse(shrnuti, nesedi.length,
                "Přepsat MO u všech " + nesedi.length + " zemí — kde je vyplněné políčko, platí to číslo",
                () => { opravMO(pole.map(v => sVlastniMO(v.nalez, v.vlastni.value))); poOpraveVOkne(); },
                "mo-vse"));

            const tlacitkoMO = (text, akce, zelene, titulek, naKlik) => {
                const a = document.createElement("a");
                a.href = "#";
                a.textContent = text;
                a.title = titulek;
                a.setAttribute("data-akce", akce);
                a.style.cssText = "display:inline-block;margin:3px 5px 0 0;padding:1px 8px;border-radius:4px;text-decoration:none;cursor:pointer;"
                    + (zelene ? "background:#1e4a16;border:1px solid #4a8a3a;color:#d8ffd0;" : "background:#3a1508;border:1px solid #7a3010;color:#e8d3a0;");
                a.onclick = (ev) => { ev.preventDefault(); ev.stopPropagation(); naKlik(); };
                return a;
            };
            const mapa = mapaProMO();
            if (mapa && skupiny.length > 1) {
                blok.appendChild(tlacitkoMO("Ukázat všechny na mapě", "mo-mapa-vse", false, "Zakroužkuje země na mapě, potvrdit se dají rovnou tam",
                    () => { zavriOkno(); mapa.kontrola(null); }));
            }

            skupiny.forEach(g => {
                const d = document.createElement("div"), pocet = g.nalezy.length;
                d.style.cssText = "margin:6px 0 0 0;padding:5px 0 5px 8px;border-left:4px solid " + g.barva + ";";
                const hlava = document.createElement("div");
                const stitek = document.createElement("span");
                stitek.style.cssText = "display:inline-block;background:" + g.barva + ";color:#000;font-weight:bold;border-radius:8px;padding:0 8px;margin-right:7px;";
                stitek.textContent = "MO " + g.zListu + " → " + g.na;
                hlava.appendChild(stitek);
                const kolik = document.createElement("b");
                kolik.style.color = "#ffc800";
                kolik.textContent = pocet + (pocet === 1 ? " zem" : pocet < 5 ? " země" : " zemí");
                hlava.appendChild(kolik);
                hlava.appendChild(document.createTextNode(" · " + g.kouzlo + (g.kat ? ", " + g.kat : "")));
                d.appendChild(hlava);
                const proc = document.createElement("div");
                proc.style.cssText = "color:#a08c68;";
                proc.textContent = g.proc;
                d.appendChild(proc);

                const rozbaleno = pocet === 1 || !!stav.moRozbaleno[g.klic];
                const mojePole = [];
                if (!rozbaleno) {
                    const jmena = document.createElement("div");
                    jmena.style.color = "#ddd";
                    jmena.textContent = g.nalezy.map(n => n.zeme + (/až/.test(g.na) ? " (" + n.navrh.replace(/^MO/, "") + ")" : "")).join(", ");
                    d.appendChild(jmena);
                }

                g.nalezy.forEach(n => {
                    const vlastni = document.createElement("input");
                    vlastni.type = "text";
                    vlastni.size = 3;
                    vlastni.placeholder = String(n.mapa);
                    vlastni.title = "Vlastní MO (jen číslo). Prázdné = použije se návrh " + n.navrh + ".";
                    vlastni.style.cssText = "width:30px;font-size:11px;margin-left:5px;background:transparent;color:#ddd;border:1px solid #553311;";
                    pole.push({ nalez: n, vlastni: vlastni });
                    mojePole.push({ nalez: n, vlastni: vlastni });
                    if (!rozbaleno) return;
                    const radek = document.createElement("div");
                    radek.style.cssText = "margin:1px 0;color:#ff8866;";
                    radek.title = n.popis;
                    if (n.id != null) radek.appendChild(odkazNaMapu(n.id));
                    radek.appendChild(document.createTextNode(n.zeme + " → " + n.navrh.replace(/^MO/, "")));
                    radek.appendChild(vlastni);
                    d.appendChild(sAkcemi(radek,
                        () => { opravMO([sVlastniMO(n, vlastni.value)]); poOpraveVOkne(); },
                        "Přepsat MO v listu — návrh " + n.navrh + ", nebo co je v políčku",
                        () => ignoruj("mo", n), "mo"));
                });

                if (pocet > 1) {
                    d.appendChild(tlacitkoMO("✓ Přepsat " + (pocet < 5 ? "všechny " : "všech ") + pocet, "mo-skupina", true, "Přepíše MO v listu u celé skupiny",
                        () => { opravMO(mojePole.map(v => sVlastniMO(v.nalez, v.vlastni.value))); poOpraveVOkne(); }));
                    d.appendChild(tlacitkoMO("✗ Nechat", "mo-nechat", false, TITULEK_IGNOR, () => {
                        const ig = nactiIgnor();
                        g.nalezy.forEach(n => { ig[klicNalezu("mo", n)] = true; });
                        ulozIgnor(ig);
                        vykresli();
                        otevriOknoTed();
                    }));
                }
                if (mapa) {
                    d.appendChild(tlacitkoMO("Ukázat na mapě", "mo-mapa", false, "Zakroužkuje země na mapě, potvrdit se dají rovnou tam",
                        () => { zavriOkno(); mapa.kontrola(g.klic); }));
                }
                if (pocet > 1) {
                    d.appendChild(tlacitkoMO(rozbaleno ? "sbalit ▴" : "po jedné ▾", "mo-rozbal", false, "Vlastní hodnota a potvrzení u každé země zvlášť",
                        () => { stav.moRozbaleno[g.klic] = !rozbaleno; otevriOknoTed(); }));
                }
                blok.appendChild(d);
            });

            if (k.neovereno.length) {
                const skupinyN = {};
                const poradiN = [];
                k.neovereno.forEach(n => {
                    if (!skupinyN[n.duvod]) { skupinyN[n.duvod] = []; poradiN.push(n.duvod); }
                    skupinyN[n.duvod].push(n);
                });
                poradiN.forEach(duvod => {
                    const g = skupinyN[duvod];
                    const hl = document.createElement("div");
                    hl.style.cssText = "color:#99aa88;margin:3px 0 0 0;";
                    hl.innerHTML = "<b>" + g.length + "</b> " + (g.length === 1 ? "zem" : "zemí")
                        + " nelze ověřit — " + skAttrSafe(duvod);
                    blok.appendChild(hl);

                    const sez = document.createElement("div");
                    sez.style.cssText = "margin-left:16px;color:#bbb;";
                    g.forEach(x => {
                        const r = document.createElement("div");
                        r.style.cssText = "margin:1px 0;";
                        if (x.id != null) r.appendChild(odkazNaMapu(x.id));
                        r.appendChild(document.createTextNode(x.zeme));
                        sez.appendChild(r);
                    });
                    blok.appendChild(sez);
                });
            }

            if (k.neznameZeme.length) {
                const d = document.createElement("div");
                d.style.cssText = "color:#996655;margin:1px 0;";
                d.textContent = "Na mapě jsem nenašel: " + k.neznameZeme.join(", ");
                blok.appendChild(d);
            }
            kam.appendChild(blok);
        }

        let nacitani = null;

        function nactiPodklady(vynutit) {
            if (nacitani) return nacitani;
            nacitani = nactiPodkladyOpravdu(vynutit).finally(() => { nacitani = null; });
            return nacitani;
        }

        async function nactiPodkladyOpravdu(vynutit) {
            const konecMereni = window.DarkElfUtils.Mereni.usek('ML: nactiPodklady (mapa + alianční kouzla)');
            let sleva = { nejlepsi: 0, moje: 0, dostupne: false };
            let idx = null, idxId = null, hraci = null, zeme = null;
            let hlavicka = null, mapaCizi = false, rasa = null;

            const B = window.DarkElfUtils.BuildingsAPI;
            if (B && vynutit) B.zapomen();
            const stavbyP = B ? B.fetch().catch(() => null) : Promise.resolve(null);
            try {

                await window.DarkElfUtils.MapAPI.fetch(null, !!vynutit);
                const hl = window.DarkElfUtils.MapAPI.getHeader();
                hlavicka = hl;

                rasa = rasaPrihlaseneho();
                sleva = window.DarkElfUtils.Spells.slevaRozsah(rasa ? rasa.id : null);
                const cache = window.DarkElfUtils.Cache.get("api", "map_json");

                const M = window.DarkElfUtils.MapAPI;
                mapaCizi = !!(cache && M._patriPrihlasenemu && !M._patriPrihlasenemu(cache));
                if (cache && cache.zeme && !mapaCizi) {
                    zeme = cache.zeme;
                    idx = indexZemi(cache.zeme);
                    idxId = indexZemiPodleId(cache.zeme);

                    const jm = [];
                    cache.zeme.forEach(z => { if (z.hrac && jm.indexOf(z.hrac) === -1) jm.push(z.hrac); });
                    hraci = jm;
                }
            } catch (er) {  }

            let mojeId = null;
            try {
                const ja = window.DarkElfUtils.MapAPI.getMe ? window.DarkElfUtils.MapAPI.getMe() : null;
                mojeId = (ja && ja.id) || (hlavicka && hlavicka.id_hrace != null ? hlavicka.id_hrace : null);
            } catch (er) { mojeId = null; }
            const hrdinoveP = (zeme && !mapaCizi)
                ? nactiMOHrdinu(zeme, mojeId, vynutit).catch(() => ({})) : Promise.resolve({});

            let cast = null;
            try { cast = await window.DarkElfUtils.SpellsCastAPI.fetch(true); } catch (er) { cast = null; }

            let utoky = null;
            try {
                const a = await window.DarkElfUtils.AttacksAPI.fetch(true);
                utoky = a ? window.DarkElfUtils.AttacksAPI.dobyvaneZeme(a) : null;
            } catch (er) { utoky = null; }

            const stavby = await stavbyP;
            if (stavby && !stavby.slepa) HAJ_STAV.stavby = stavby;
            MO_HRDINU.pct = await hrdinoveP;

            if (mapaCizi) {
                hlavicka = null;
                rasa = null;
                sleva = { nejlepsi: 0, moje: 0, dostupne: false };
            }
            stav.sleva = sleva;
            stav.idx = idx;
            stav.idxId = idxId;
            stav.hraci = hraci;
            stav.zeme = zeme;
            stav.hlavicka = hlavicka;
            stav.mapaCizi = mapaCizi;
            stav.rasa = rasa;
            stav.cast = cast;
            stav.utoky = utoky;

            stav.mojeSK = mojeSKZeSeznamu(cast, hlavicka);
            if (zeme) naplnSoupiskuVolby(alianceVMape(zeme));
            obnovMiry();
            konecMereni();
        }

        function ulozHotovy(text) {
            try {
                localStorage.setItem(odecLigaKlic("ml_hotovy"),
                    JSON.stringify({ datum: dnesniDatum(), list: text }));
            } catch (e) { }
        }

        function nactiHotovy() {
            try {
                const u = JSON.parse(localStorage.getItem(odecLigaKlic("ml_hotovy")));
                if (!u || !u.list || u.datum !== dnesniDatum()) return null;
                return u.list;
            } catch (e) { return null; }
        }

        function presunHotove() {
            stav.presunuto = [];
            if (!stav.idx || !stav.data || !stav.cast) return;
            const navrhy = navrhyZakouzleno(stav.data, stav.cast, stav.idx, nactiHlidani());
            if (!navrhy.length) return;
            presunKategorii(navrhy);
            stav.presunuto = navrhy;
        }

        let obnovaBezela = false, obnovaCeka = false;

        async function ligaJista() {
            const U = window.DarkElfUtils, M = U.MapAPI;
            if (!M || !M._patriPrihlasenemu) return true;
            try {
                const c = U.Cache.get("api", "map_json");
                if (!c || M._patriPrihlasenemu(c)) return true;
                await M.fetch();
                const nova = U.Cache.get("api", "map_json");
                return !!nova && M._patriPrihlasenemu(nova);
            } catch (e) { return false; }
        }

        async function obnovUlozene() {
            if (obnovaBezela || obnovaCeka) return;
            const revizePred = stav.revize;
            obnovaCeka = true;
            let jista;
            try { jista = await ligaJista(); } finally { obnovaCeka = false; }
            if (obnovaBezela) return;
            if (!jista) {
                stavKouzleni.style.display = "block";
                stavKouzleni.textContent = "Mapa nového účtu se ještě nenačetla, uložený list obnovím, "
                    + "až bude (zavři a otevři ML).";
                return;
            }
            const list = nactiHotovy();
            if (!list) return;
            obnovaBezela = true;
            if (!vstup.value && !stav.data) stav.poleAuto = "";
            await nactiPodklady();

            if (stav.revize !== revizePred) return;
            const konecMereni = window.DarkElfUtils.Mereni.usek('ML: obnova po refreshi (parse + panel)');
            stav.data = parseML(list, { hraci: stav.hraci, zemeIdx: stav.idx, rozhodnuti: stav.rozhodnuti });
            presunHotove();
            vykresli();
            konecMereni();
            ulozHotovy(zpetnyText.value);

            let znovu = false;
            try {
                znovu = sessionStorage.getItem(OKNO_ZNOVU_KLIC) === "1";
                sessionStorage.removeItem(OKNO_ZNOVU_KLIC);
            } catch (e) { }
            if (znovu) otevriOknoTed();
        }

        obnovit.onclick = async (e) => {
            e.preventDefault();
            if (!stav.data) return;
            const puvodni = obnovit.textContent;
            obnovit.textContent = "…";
            await nactiPodklady(true);
            presunHotove();
            vykresli();
            ulozHotovy(zpetnyText.value);
            obnovit.textContent = puvodni;
        };

        smazat.onclick = (e) => {
            e.preventDefault();
            if (!window.confirm("Smazat načtený ML a začít nanovo?")) return;
            try {
                localStorage.removeItem(odecLigaKlic("ml"));
                localStorage.removeItem(odecLigaKlic("ml_hotovy"));
            } catch (er) { }
            stav.data = null;
            stav.presunuto = [];
            stav.rucni = null;
            obnovaBezela = true;
            stav.poleAuto = null;
            vstup.value = "";
            vystup.innerHTML = "";
            zpetnyText.value = "";
            zpetnyText.style.display = "none";
            kopirovat.style.display = "none";
            stavKouzleni.textContent = "";
            zavriOkno();
            vstup.focus();
        };

        tlacitko.onclick = async (e) => {
            e.preventDefault();

            if (!vstup.value.trim()) {
                if (!nactiSoupiskuVolbu().length) {
                    stavKouzleni.textContent = "Vlep nejdřív magic list — prázdné pole nechroustám.";
                    stavKouzleni.style.display = "block";
                    vstup.focus();
                    return;
                }
                if (stav.data) {
                    await nactiPodklady();
                    await doplnSoupiskuDoListu();
                    vykresli();
                    ulozHotovy(zpetnyText.value);
                    return;
                }
                vstup.value = nactiHotovy() || hlavickaDnes();
            }

            try { localStorage.setItem(odecLigaKlic("ml"), vstup.value); } catch (er) {}

            const revizePred = stav.revize;
            const radkyPred = vsechnyRadky(stav.data);

            await nactiPodklady();

            const pribyle = (stav.revize !== revizePred)
                ? vsechnyRadky(stav.data).filter(r => radkyPred.indexOf(r) === -1)
                : [];

            stav.data = parseML(vstup.value, { hraci: stav.hraci, zemeIdx: stav.idx, rozhodnuti: stav.rozhodnuti });
            if (pribyle.length) {
                const cil = stav.data.sekce[0] || (stav.data.sekce[0] = { nazev: "", radky: [] });
                pribyle.forEach(r => cil.radky.push(r));
            }
            await doplnSoupiskuDoListu();
            presunHotove();
            vykresli();

            obnovaBezela = true;
            ulozHotovy(zpetnyText.value);

            otevriOknoTed();
            if (pocetKVyrizeni()) uhniMagii(true);
        };

        function hlidejBunku(ta) {
            if (!ta || typeof MutationObserver !== "function") return;
            const obs = new MutationObserver(() => {
                const obsah = ta.textContent;
                if (obsah === ta.value) return;
                ta.value = obsah;
                ["input", "change"].forEach(ev =>
                    ta.dispatchEvent(new Event(ev, { bubbles: true })));
            });
            obs.observe(ta, { childList: true, characterData: true, subtree: true });
        }

        function formularPodpis() {
            const ta = document.getElementById("textAreaMagic");
            let s = (ta ? ta.value : "") + "|";
            for (let i = 1; i <= 5; i++) {
                const sel = document.getElementById("K" + i);
                s += (sel ? sel.value : "") + ",";
            }
            return s;
        }
        let podpisFormulare = null;

        function sledujFormular() {
            if (formularPodpis() !== podpisFormulare) prekresliFormular();
        }

        function hlaskaMiru() {
            const v = stav.mirVynechano;
            if (!v) return "";
            return "<span style='color:#ff8866'>Mír, nenaloženo: " + vypisMiru(v.zeme)
                + ". <a href='#' data-akce='mir-presto' style='color:#ddd'>Naložit i tak</a></span>";
        }
        stavKouzleni.addEventListener("click", (e) => {
            const akce = e.target && e.target.getAttribute ? e.target.getAttribute("data-akce") : null;
            if (akce === "mir-zadny") { e.preventDefault(); ulozMir(hlavickaMapy()); poZmeneMiru(); return; }
            if (akce !== "mir-presto") return;
            e.preventDefault();
            const v = stav.mirVynechano;
            if (!v) return;
            stav.mirVynechano = null;

            if (stav.davka && stav.davka.poradi.indexOf(v.klic) > -1) naklikniRadek(v.radek, v.klic);
            naklikniRadek(v.radek, v.klic);
            prekresliFormular("");
            vykresli();
        });

        function prekresliFormular(hint) {
            podpisFormulare = formularPodpis();
            const f = spocitejFormular(document);

            if (!f.polozky.length || !f.zeme.length) {
                stavKouzleni.style.display = "none";
                stavKouzleni.textContent = "";
                return;
            }

            const popis = f.polozky.map(p =>
                skAttrSafe(window.DarkElfUtils.Spells.zkratka(p.nazev))
                + (p.nasobek > 1 ? " " + p.nasobek + "×" : "")).join(" + ");

            let html = "Naloženo: <b>" + popis + "</b>"
                + " · " + f.zeme.length + (f.zeme.length === 1 ? " zem" : " zemí")
                + (f.cena != null ? " · <b>" + cz(f.cena) + " many</b>" : "")
                + (f.zbude != null ? " · zbude " + cz(f.zbude) : "");
            if (hint) html += "<br><span style='color:#999'>" + hint + "</span>";
            if (f.zbude != null && f.zbude < 0) {
                html += "<br><span style='color:#ff8866'>⚠ Na tohle nemáš manu.</span>";
            }

            if (stav.mirVynechano && stav.davka && stav.davka.poradi.indexOf(stav.mirVynechano.klic) > -1) html += "<br>" + hlaskaMiru();

            const L = window.DarkElfUtils.Spells.LIST;
            const cervene = f.polozky.some(p => L[p.nazev] && L[p.nazev].typ === "cervene");
            const mir = cervene ? zemeSMirem(f.zeme, stav.idx, mojeMiry()) : [];
            if (mir.length) html += "<br><b style='color:#ff5050'>⚠ Tady máš mír: " + vypisMiru(mir) + "</b>";
            const ja = hlavickaMapy();
            if (cervene && ja && !zapsaneMiry(ja) && f.zeme.some(j => { const z = stav.idx && stav.idx[normalizeText(j)]; return z && z.hrac && z.id_hrac != null && !jeNaseZem(z, ja); })) {
                html += "<br><span style='color:#ffaa33'>⚠ Míry účtu " + skAttrSafe(jmenoUctu(ja)) + " nejsou vyplněné, nehlídám je. "
                    + "<a href='#' data-akce='mir-zadny' style='color:#ddd'>Žádný mír nemá</a></span>";
            }

            stavKouzleni.innerHTML = html;
            stavKouzleni.style.display = "block";
        }

        function rucniMOZPole() {
            const pole = document.getElementById("ml_mo");
            const v = ctiPoleMO(pole && pole.value);
            return (v.prazdne || !v.platne) ? null : v;
        }

        async function nabidniZFormulare() {
            const ta = document.getElementById("textAreaMagic");
            const kouzla = kouzlaZFormulare(document);
            const zeme = parseLands(ta ? ta.value : "");
            stav.zFormulare = null;
            if (!zeme.length) {
                stavKouzleni.textContent = "V herní buňce nejsou žádné země.";
                telo.style.display = "block";
                hlavicka.textContent = "▾ Přehled magic listu";
                return;
            }

            const bezKouzla = !kouzla.length;

            const zPole = rucniMOZPole();
            const rucniMO = zPole ? zPole.mo : "";
            const skmaxVse = !!(zPole && zPole.skmax);
            if (zPole && bezKouzla) {
                stav.zFormulare = [{ kouzlo: null, typ: null, nasobek: 1, mo: rucniMO,
                                     pevne: true, zeme: zeme.slice(), skupina: 0,
                                     skmax: skmaxVse }];
                stavKouzleni.textContent = "";
                telo.style.display = "block";
                hlavicka.textContent = "▾ Přehled magic listu";
                vykresli();
                return;
            }
            if (zPole) {
                if (!stav.data) {
                    stav.data = { hlavicka: null, nejista: [], nezarazeno: [], hraci: [],
                                  sekce: [{ nazev: "", radky: [] }] };
                }
                const cil = stav.data.sekce[0] || (stav.data.sekce[0] = { nazev: "", radky: [] });
                kouzla.forEach(k => {
                    cil.radky.push({
                        kouzlo: window.DarkElfUtils.Spells.byName(k.nazev),
                        mo: rucniMO, poznamka: "", kat: KAT_VYCHOZI, skmax: skmaxVse,
                        nasobek: k.nasobek, prio: false, zeme: zeme.slice()
                    });
                });
                zmenaDat();
                telo.style.display = "block";
                hlavicka.textContent = "▾ Přehled magic listu";
                vykresli();
                ulozHotovy(zpetnyText.value);
                return;
            }

            if (!stav.idx) {
                stavKouzleni.textContent = "Načítám mapu…";
                await nactiPodklady();
            }
            stavKouzleni.textContent = stav.idx
                ? ""
                : "Mapa se nenačetla — MO doplň ručně.";
            stav.zFormulare = navrhZFormulare(
                bezKouzla ? [{ nazev: null, typ: null, nasobek: 1 }] : kouzla, zeme, stav.idx);
            telo.style.display = "block";
            hlavicka.textContent = "▾ Přehled magic listu";
            vykresli();
        }

        function ukazMimoML() {
            const ta = document.getElementById("textAreaMagic");
            const zeme = parseLands(ta ? ta.value : "");
            stavKouzleni.style.display = "block";
            stavKouzleni.textContent = "";
            if (!zeme.length) { stavKouzleni.textContent = "V herní buňce nejsou žádné země."; return; }
            if (!stav.data) { stavKouzleni.textContent = "Nejdřív načti ML (Přechroustat)."; return; }
            const v = zemeMimoML(stav.data, zeme);
            const celkem = v.mimo.length + v.vML.length + v.utok.length;
            const hlava = document.createElement("div");
            hlava.setAttribute("data-akce", "mimo-ml-vysledek");
            hlava.textContent = v.mimo.length
                ? ("Mimo ML " + v.mimo.length + " z " + celkem + ": " + v.mimo.join(", "))
                : ("Všech " + celkem + " zemí v ML je.");
            hlava.style.cssText = "color:" + (v.mimo.length ? "#ffcc66" : "#88bb66") + ";";
            stavKouzleni.appendChild(hlava);
            if (v.utok.length) {
                const u = document.createElement("div");
                u.style.cssText = "color:#999;";
                u.textContent = "jen jako útok u hráče: " + v.utok.join(", ");
                stavKouzleni.appendChild(u);
            }
            if (v.mimo.length && v.mimo.length < celkem) {
                const a = document.createElement("a");
                a.href = "#";
                a.setAttribute("data-akce", "mimo-ml-nechat");
                a.textContent = "nechat v buňce jen tyhle";
                a.style.cssText = "color:#cc9944;text-decoration:underline dotted;";
                a.onclick = (ev) => { ev.preventDefault(); nalozZeme(v.mimo, stav.idx); };
                stavKouzleni.appendChild(a);
            }
        }

        (function pridejTlacitkoML() {
            const herni = document.getElementById("b_send_selected");
            if (!herni || !herni.parentNode || document.getElementById("ml_z_formulare")) return;
            const b = document.createElement("input");
            b.type = "button";
            b.id = "ml_z_formulare";
            b.className = herni.className || "butt_sml";
            b.value = "ML";
            b.title = "Načíst naklikaná kouzla a země jako požadavek do magic listu."
                + " Nic nesesílá.";
            b.style.cssText = "margin-bottom:6px;margin-left:4px;padding:4px 10px;cursor:pointer;";
            b.onclick = (e) => { e.preventDefault(); nabidniZFormulare(); };
            herni.parentNode.insertBefore(b, herni.nextSibling);

            const mo = document.createElement("input");
            mo.type = "text";
            mo.id = "ml_mo";
            mo.size = 3;
            mo.placeholder = "MO";
            mo.title = "MO pro všechny napsané země. Číslo → vloží se do ML rovnou,"
                + " bez schvalování. Prázdné → MO se dopočítá z mapy a nabídne ke kontrole."
                + " „max\" / „top\" = SKmax pro všechno (samotné: MO z mapy; 75 max: rovnou).";
            mo.style.cssText = "width:34px;margin-left:4px;font-size:11px;text-align:center;"
                + "background:transparent;color:#ddd;border:1px solid #553311;";
            b.parentNode.insertBefore(mo, b.nextSibling);

            const mimo = document.createElement("input");
            mimo.type = "button";
            mimo.id = "ml_mimo";
            mimo.className = herni.className || "butt_sml";
            mimo.value = "kontrola";
            mimo.title = "Kontrola: které země z herní buňky v magic listu nejsou. Nic nesesílá ani nemění.";
            mimo.style.cssText = "margin-bottom:6px;margin-left:4px;padding:4px 6px;cursor:pointer;";
            mimo.onclick = (e) => { e.preventDefault(); ukazMimoML(); };
            mo.parentNode.insertBefore(mimo, mo.nextSibling);

            herni.parentNode.insertBefore(stavKouzleni, mimo.nextSibling);

            ["cb_my_lands", "cb_enemy_lands", "cb_vladce"].forEach(id => {
                const sel = document.getElementById(id);
                if (sel) sel.style.maxWidth = "200px";
            });

            for (let i = 1; i <= 5; i++) {
                const sel = document.getElementById("K" + i);
                if (sel) sel.addEventListener("change", sledujFormular);
            }
            const ta = document.getElementById("textAreaMagic");
            if (ta) {
                ["input", "keyup", "change"].forEach(ev =>
                    ta.addEventListener(ev, sledujFormular));
            }

            setInterval(sledujFormular, 400);
            hlidejBunku(ta);
            prekresliFormular();
        })();

        if (nactiHotovy()) {
            telo.style.display = "block";
            hlavicka.textContent = "▾ Přehled magic listu";
            obnovUlozene();
        }

        window.addEventListener("pagehide", () => {
            try {
                if (najdiOkno()) sessionStorage.setItem(OKNO_ZNOVU_KLIC, "1");
            } catch (e) { }
            zavriOkno();
            const mapa = mapaProMO();
            if (mapa) mapa.konec();
        });
    }

    function jeNaseZem(z, ja) {
        return !!ja && !!z && z.id_hrac != null && (String(z.id_hrac) === String(ja.id_hrace)
            || (!!Number(ja.id_aliance) && String(z.id_aliance) === String(ja.id_aliance)));
    }

    function sousedeZeSmluv(smlouvy) {
        const out = {}, VALKA = 6;
        ((smlouvy && smlouvy.smlouvy) || []).forEach(s => {
            const p = s.private || {}, v = s.public || {}, seznam = out[s.id] = [];
            for (let i = 1; i <= 10; i++) {
                if (s["s" + i] == null) continue;
                seznam.push({ id: s["s" + i], smlouva: p["d" + i] || p["sm" + i] || 0,
                              valka: p["sm" + i] === VALKA || p["d" + i] === VALKA || v["w" + i] === 1 });
            }
        });
        return out;
    }

    function sousedniHraci(sousede, zeme, idxId, ja) {
        const out = {};
        (zeme || []).filter(z => ja && z.id_hrac != null && String(z.id_hrac) === String(ja.id_hrace)).forEach(z => {
            (sousede[z.id] || []).forEach(s => {
                const c = idxId[s.id];
                if (!c || !c.hrac || jeNaseZem(c, ja)) return;
                const h = out[c.id_hrac] || (out[c.id_hrac] = { id: String(c.id_hrac), hrac: c.hrac, hranic: 0, valka: false, smlouva: 0 });
                h.hranic++;
                h.valka = h.valka || s.valka;
                h.smlouva = h.smlouva || s.smlouva;
            });
        });
        return Object.keys(out).map(k => out[k]).sort((a, b) => (b.hranic - a.hranic) || a.hrac.localeCompare(b.hrac, "cs"));
    }

    function klicMiru(ja) { return odecLigaKlic("mir_" + (ja && ja.id_hrace)); }

    function zapsaneMiry(ja) {
        if (!ja || ja.id_hrace == null) return null;
        try {
            const u = JSON.parse(localStorage.getItem(klicMiru(ja)));
            if (!u || !u.hraci || (ja.den != null && u.den != null && Number(ja.den) < Number(u.den))) return null;
            return u.hraci;
        } catch (e) { return null; }
    }
    function nactiMiry(ja) { return zapsaneMiry(ja) || {}; }

    function ulozMir(ja, id, jmeno, ano) {
        if (!ja || ja.id_hrace == null) return;
        const hraci = Object.assign({}, nactiMiry(ja));
        if (id != null) { if (ano) hraci[id] = jmeno; else delete hraci[id]; }
        try { localStorage.setItem(klicMiru(ja), JSON.stringify({ den: ja.den, hraci: hraci })); } catch (e) { }
    }

    function zemeSMirem(jmena, idx, miry) {
        return (jmena || []).map(j => ({ zeme: j, z: idx ? idx[normalizeText(j)] : null }))
            .filter(x => x.z && x.z.id_hrac != null && miry[x.z.id_hrac])
            .map(x => ({ zeme: x.zeme, hrac: x.z.hrac }));
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", init);
    } else {
        init();
    }

})();
