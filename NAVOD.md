# Návod

Skript nedělá nic sám od sebe. Přečte magic list, doplní k němu, co ví z mapy
a z aliančních kouzel, a předvyplní ti formulář. **Poslední klik je vždycky tvůj.**

- [Kde to najdeš](#kde-to-najdeš)
- [Vložení magic listu](#vložení-magic-listu)
- [Přehled](#přehled)
- [Kontrola MO](#kontrola-mo)
- [Magický háj na tvojí zemi](#magický-háj-na-tvojí-zemi)
- [Míry](#míry)
- [Okno s nálezy](#okno-s-nálezy)
- [Kouzlení](#kouzlení)
- [Kouzlení na hráče](#kouzlení-na-hráče)
- [Během dne](#během-dne)
- [Kategorie](#kategorie)
- [Jak psát magic list](#jak-psát-magic-list)
- [Co skript neumí](#co-skript-neumí)

---

## Kde to najdeš

Otevři ve hře **Magie**. Pod herním formulářem přibude řádek
**„▸ Přehled magic listu"** — klikem se rozbalí.

![Tlačítko Přehled magic listu](obrazky/01-tlacitko.png)

Nad ním přibude tlačítko **ML** a vedle něj políčko **MO** — to je opačný směr,
z formuláře do listu, a je popsaný v [Z formuláře do listu](#z-formuláře-do-listu).

---

## Vložení magic listu

Vlep do pole celý list, jak ho máte v alianci — **nemusíš nic přepisovat do
zkratek**, skript si poradí i s tím, jak to píšou ostatní. Pak dej
**„Přechroustat"**.

![Vložení listu a tlačítko Přechroustat](obrazky/02-vlepeni.png)

Vedle jsou ještě **⟳** (načíst znovu alianční kouzla) a **✕** (smazat list
a začít nanovo).

---

## Přehled

![Přehled magic listu](obrazky/03-prehled.png)

Nahoře je **datum listu**. Když nesedí s dnešním dnem, skript se ozve:
*„ML 7.9. ⚠ dnes je 8.9. — je to včerejší list?"* Snadno se totiž stane, že
člověk edituje včerejšek.

Pod tím **„řadit: priority · hráči · MO"** — tři pohledy na tentýž list.
„Hráči" seskupí země podle majitele z mapy, takže si můžeš projet jednoho
protivníka najednou. **Společný list se tím nemění**, je to jen zobrazení.

![Řazení podle hráčů](obrazky/07-pohledy.png)

### Řádky

Každý řádek je jeden požadavek: kouzlo, kolikrát, na kolik zemí a za kolik.

- **`Nespo 2× MO5 · 1 zemí · 80`** — dvakrát nespo na zem s magickou obranou 5.
- **Barevný proužek vlevo** ukazuje, jakou máš šanci to prokouzlit se svou SK.
- **Cena je rozsah** (`156–240`), protože se u některých kouzel počítá
  s **alianční slevou** — nižší číslo je s ní, vyšší bez.
- **Klik na řádek** (ne na počet zemí) otevře editor: MO, kouzlo, počet seslání
  i jednotlivé země. Zem se dá odebrat a dokud je editor otevřený, jde to vrátit.

### Souhrn

**`Sesláno 3/59 · zbývá 56 · 2 312–2 480 many`**

Je to postup **v tomhle listu**, ne tvůj denní limit: 3 seslání z 59 jsou hotová,
56 zbývá. **Cena je jen za to, co zbývá** — co je v Zakouzleno, se už nepočítá.

Počítají se **seslání, ne země**: `2×` na čtyřech zemích je osm seslání.

Úplně dole je uklizený list ve zkratkách a tlačítko **„Kopírovat zpět do ML"** —
ten se posílá zpátky do společného.

---

## Kontrola MO

Skript **dopočítá magickou obranu neutrálních zemí z mapy**, takže ji nikdo
nemusí psát ručně. Když se to, co spočítal, rozchází s listem, nabídne opravu:

> **MO 0 → 50+** · 3 země · nespo, Prio 1
> Stojí tam Obranná magická věž (+50).
> Zem mořeplavců, Pirátská krčma, Zámostí
> **[ ✓ Přepsat všechny 3 ] [ ✗ Nechat ] [ po jedné ▾ ]**

Od verze 1.80 jsou nálezy **po skupinách**: země se stejným kouzlem, stejnou MO
v listu a stejným důvodem jsou pohromadě. Štítek **`MO 0 → 50+`** znamená
„v listu je 0, podle mapy je to aspoň 50".

- **✓ Přepsat všechny** opraví MO v listu u celé skupiny.
- **✗ Nechat** skupinu schová do půlnoci, list se nezmění.
- **po jedné ▾** rozbalí jednotlivé země. U každé jde napsat vlastní číslo, když
  víš líp než mapa.

**U hráčských zemí je dopočet nespolehlivý** — tam má list přednost, a proto se
nic nepřepisuje samo.

---

## Magický háj na tvojí zemi

Magický háj přidává +10 proti červeným kouzlům. Na vlastní zem se červené kouzlo
píše jen při odchodu, kdy se háj stejně zbourá, takže se do MO u tvých zemí
**nepočítá**.

Aby se na zbourání nezapomnělo, visí v panelu připomínka **„🌳 Zbourej háj"** se
zeměmi, kde háj ještě stojí a míří na ně červené kouzlo. Červeně jsou ty, kam už
letí kouzlo, které by se s hájem odrazilo. Po zbourání připomínka sama zmizí,
křížkem se schová do půlnoci. Magic list se kvůli ní nemění.

---

## Míry

Mír se domlouvá přes zprávy, takže ho skript z hry nepozná. Pod Soupiskou je proto
řádek **„Míry"** se jménem účtu, za který zrovna hraješ. Klikem se rozbalí tvoji
cizí sousedé a **zaškrtneš ty, se kterými máš mír**. Hráče, se kterým nesousedíš,
přidáš dole přes **„+ přidat dalšího hráče…"**.

- Zem hráče, se kterým máš mír, se **k červenému kouzlu nenaloží**. Skript napíše,
  které země vynechal, a odkazem **„Naložit i tak"** je vrátíš.
- Když takovou zem napíšeš do buňky ručně, uvidíš **„⚠ Tady máš mír"**.
- Žlutá kouzla a společný magic list se tím nemění.

**Každý účet má vlastní seznam.** Dokud ho nikdo nevyplní, svítí tam
**„nevyplněné"** a u červeného kouzla na cizího hráče je varování. Když žádný mír
nemáš, klikni na **„Žádný mír nemá"**. S novým věkem ligy se začíná nanovo.

---

## Okno s nálezy

Otevřeš ho řádkem **„⚠ 2 věci čekají na vyřízení — otevřít"**. Sám vyskočí
**jen po Přechroustat** — když ho zavřeš, zůstane zavřené a neotvírá se znovu
při každém novém nálezu. Žije jen s **otevřenou Magií**: jakmile z ní odejdeš,
zavře se, protože nemá smysl mluvit o listu, který nevidíš.

### Fajfka, křížek, ignorovat

Každý řádek má vpravo dvě značky:

| Značka | Co udělá |
|---|---|
| **✓** | provede opravu — přepíše MO, vrátí zem do plánu, doplní čárku |
| **✗** | **ignoruje do půlnoci**: řádek zmizí dolů do „Ignorováno" a přestane se počítat |

**✓ je jen tam, kde je oprava jednoznačná.** Informativní řádky (neprošlo,
poslali totéž, škály) mají jen ✗ — u nich není co odklikat za tebe. U sporu na
škále fajfka schválně chybí: má pod sebou pojmenované volby a jediné tlačítko,
které by jednu z nich vybralo, je přesně to, čím se dá omylem zakouzlit.

Když na zem už letí část toho, co si řádek vyžádal, nabídne okno pod hláškou
**až tři volby**: levnější náhradu (`K (100)`, `krupky + vír (100)`), **zmenšení
počtu seslání**, a když už není co kouzlit, **smazání země z řádku**. Poslední je
vždycky **nechat, jak je** — tím se hláška schová do půlnoci. Klik sáhne jen na
tu jednu zem; MO, priorita i požadavek na sílu zůstanou.

Když je ve skupině víc řádků, je v jejím nadpisu **„✓ vše"** — platí jen pro tu
skupinu, ne pro celé okno.

**Po každé akci se okno překreslí**, takže se seznam postupně zmenšuje, dokud
nezbude nic.

### Oprava řádku přímo v okně

Od verze 1.81 má nepoznaný řádek nebo neznámá zem pod sebou **políčko s celým řádkem
listu**. Oprav ho a dej **Uložit** (nebo Enter). Když v řádku chybí kouzlo, vyber ho
v roletce vedle a dopíše se na začátek; MO si můžeš připsat ručně. U řádku s víc
kouzly vymění roletka jen to, které skript nezná, ostatní i MO zůstanou (od 1.82).

Řádek zůstává **ve své sekci**, takže co bylo v Prio 1, bude po opravě zase v Prio 1.

Dokud je v listu co opravit, zůstane i po obnovení stránky v poli nad Přechroustat.
Nový list do něj prostě vlož, starý se přepíše celý. Když není co opravovat, je pole
po obnovení prázdné a list najdeš v přehledu pod ním.

**Na telefonu** s [Mobilní hrou](https://github.com/goringardevang-alt/darkelf-mobilni-hra)
1.17 a novější se Magie po otevření nálezů schová do štítku vpravo a po zavření se vrátí.

### Ignorováno

Ignorované se **neztrácí** — leží sbalené dole jako **„Ignorováno do půlnoci (3)"**
a odkazem **↩** se dá vrátit mezi nálezy. V přehledu je vidět „· 3 ignorováno".

Platí to na **přesně tu věc**: zem, kouzlo, druh nálezu i čísla. Když se situace
změní (jiná MO, jiná síla seslání), je to nový nález a ozve se znovu. O půlnoci
je stejně všechno jinak, takže se seznam sám vynuluje.

### Co v okně bývá

**Otázky** — když ve štítku zbyde text, skript se zeptá, jestli je to jméno
hráče, nebo poznámka. U čísla řádku vidíš, čeho se to týká. Když všechny země
toho řádku patří jednomu hráči, nabídne ho v roletce.

> Jméno hráče se z listu **zahazuje**, poznámka u řádku **zůstane**.

Odpověď si pamatuje; zapomenout ji jde odkazem **„zapomenout uložená rozhodnutí"**.

**Chyby zápisu** — chybějící čárka, kouzlo, které nepoznal, zem, která na mapě
není. Skript to **neopravuje sám** — jen řekne, kde to je. Přidat jednu čárku
ručně je míň práce než tomu věřit.

**Poslali totéž** — stejné kouzlo na tutéž zem od více lidí. U nespo to bývá
záměr (skládá se), u ostatních většinou ne.

**Škály** — na zem už letí něco, co dělá totéž, takže nemá smysl posílat plný
počet.

---

## Kouzlení

### Z listu do formuláře

Klik na **počet zemí** u řádku naloží dávku do herního formuláře: kouzlo do
roletek K1…K5 (kolikrát, tolik roletek), země do herní buňky — a rovnou je
**zaškrtne na mapě**.

![Naložení dávky do kouzlení](obrazky/05-kouzleni.png)

### Víc řádků najednou

Když je v listu několik řádků téhož kouzla, které se liší jen magickou obranou,
nemusíš je kouzlit po jednom:

- **klik přičte** další řádek k tomu, co je naložené,
- **klik na už naložený řádek ho zase odebere** (pozná se podle ✓ u počtu zemí),
- **klik na jiné kouzlo začne nanovo**.

Slévají se jen řádky **stejného kouzla a stejného počtu seslání**. `2×nespo`
a `nespo` dohromady nejdou: formulář má jednu sadu zemí pro všechny roletky,
takže by dvojka spadla i na země z jednonásobného řádku.

Země si můžeš ubrat i **přímo na mapě** — co tam odklikneš, zmizí z dávky
a dalším klikem se nevrátí. **V magic listu ta zem zůstane** jako nezakouzlená;
naložení je jen příprava formuláře, do listu nesahá.

> ⚠ Hra má jen **pět roletek**, takže `7×nespo` se naloží pětkrát a skript to
> řekne: *„Naloženo 5× z 7× — hra má jen pět roletek. Zbytek zůstane v ML."*
> Zbylá dvě seslání se neztratí, řádek prostě zůstane nedodělaný.

> ⚠ Zem, kterou hra nezná (překlep v listu), **zablokuje celé seslání** — hra
> na první nenalezené jméno nepošle nic. Skript proto varuje předem:
> *„⚠ Mapa nezná: Kutovv. Dokud to v buňce zůstane, hra seslání odmítne."*

Pod tlačítky pak uvidíš, co se naložilo a co tě to bude stát:

> **Naloženo: spoko · 3 zemí · 156 many · zbude 2 930**
> Zkontroluj a dej „Seslat na napsané země"

Ten řádek **žije** — mění se, jak přehazuješ roletky nebo dopisuješ země, i když
to naklikáš ručně bez skriptu. Když by dávka byla nad tvoje možnosti, ozve se:
**„⚠ Na tohle nemáš manu."**

**Odeslat musíš sám herním tlačítkem.** Skript na ně nesahá, takže se přes něj
nedá omylem zakouzlit.

### Z formuláře do listu

Opačný směr. Když si kouzla naklikáš rovnou ve hře, nemusíš totéž psát ještě
do listu — udělá to za tebe tlačítko **ML** pod „Seslat na napsané země".

Vezme, co je v roletkách K1…K5 a v herní buňce, a **rozdělí země podle jejich
magické obrany**. Když má pět zemí tři různé MO, vzniknou tři řádky — každý se
svou hodnotou, ne jeden společný průměr.

Pak se rozbalí nabídka ke schválení:

> **Z formuláře — přidat do ML:**
> do kategorie [ Prio 1 ▾ ]
> ☑ [ Spokojenost ▾ ] 2× · 3 zemí  [ 20 ]
> ☑ [ Spokojenost ▾ ] 2× · 1 zem   [ 55 max ]
> **[ Přidat do ML ]**

- **Kategorie** si vybereš z roletky (výchozí je Prio 1).
- **Zaškrtávátkem** řádek vynecháš — hodí se, když jsi něco naklikal jen na zkoušku.
- **Kouzlo** jde u řádku přepnout na **kterékoli**, i na rasové kouzlo jiné rasy,
  které ve hře v nabídce nemáš. MO se pro nové kouzlo spočítá znovu.
- **Číslo** je MO, která se zapíše do listu. Je předvyplněná z mapy a dá
  se přepsat; **prázdné pole = bez MO**, tedy požadavek 0.
- **`max`** (nebo `top`) připsané do pole zapíše řádek jako `_SKmax` — „sešli to
  nejsilnějším, co aliance má". Jde samotné i s číslem: `55 max`, `max 55`, `55max`.
- Najetím myší na řádek se ukáže, o které země jde.

Do listu se to zapíše až tlačítkem **„Přidat do ML"**.

**Kouzlo, které ve hře nemáš:** napiš jen země do herní buňky a klikni na **ML**
s prázdnými K1…K5. Nabídka se otevře s „— kouzlo —" a kouzlo vybereš v ní.

**SKmax u řádku, který už v listu je:** klikni v přehledu na název kouzla
a v editoru řádku napiš `max` do pole MO u země (`75 max` nastaví i MO).
Vyplněné pole zem samo zaškrtne.

### Políčko MO vedle tlačítka

Malé políčko hned za **ML** zkracuje cestu:

| Políčko | Co se stane |
|---|---|
| **prázdné** | MO se dopočítá z mapy a nabídne se ti ke kontrole (postup výš) |
| **číslo** | řádky se s tou MO vloží do listu **rovnou, bez schvalování** (bez kouzla v K1…K5 se otevře nabídka s tou MO, kde kouzlo vybereš) |
| **`max`** | jako číslo, ale **bez MO** — řádky se vloží jen s `_SKmax` |
| **`75 max`** | jako číslo, a k tomu `_SKmax` |

Číslo se použije **pro všechny napsané země najednou**, takže se hodí, když
víš, že jsou na tom stejně — jinak nech políčko prázdné a nech si země rozdělit.

### Tlačítko kontrola

Za políčkem MO je tlačítko **kontrola**. Vezme země z herní buňky a napíše,
které z nich **v listu nejsou** — „Mimo ML 3 z 10: …". Za zem v listu se bere
každý řádek, i Zakouzleno; země, které jsou v listu jen jako útok u hráče
(`/…/` v soupisce), vypíše zvlášť. Nic nekouzlí a list nemění.

Hodí se, když si naklikáš celý balík zemí (třeba všechny jednoho hráče)
a chceš vědět, co v listu chybí. Odkaz **„nechat v buňce jen tyhle"** pak
v buňce nechá jen chybějící a tlačítkem **ML** je pošleš do listu.

---

## Kouzlení na hráče

Hra umí na stránce **Aliance** vysypat tlačítkem soupisku protivníků rovnou
do magic listu:

```
ML 12.9.

Donzo - 33 - // -
konikPD - 15 - /Arratan,Úrodné pláně/ - nespa od Kaprika
```

Jméno, počet zemí, mezi lomítky země, **kam jde útok**, a za poslední pomlčkou
volný text, který si aliance píše sama.

Správce to umí i sám, a to pro **kterékoli aliance v lize**: pod tlačítkem
Přechroustat je řádek **Soupiska**. Klikem se rozbalí a **zaškrtneš jednu nebo víc
aliancí**, jejich hráči se do listu doplní podle mapy. Kdo už v listu je, tomu se
opraví jen počet zemí, útok mezi lomítky i poznámka mu zůstanou. Odškrtnutí odebere
jen hráče, u kterých nic dopsaného není.

**Když takový řádek v listu je**, objeví se v přehledu nahoře blok
**„Kouzlení na hráče"**. Bez něj se nic nemění a přehled vypadá jako vždycky.

Klik na hráče rozbalí jeho země z mapy, rozdělené **podle magické obrany**:

```
▾ Donzo · 33 zemí
  MO0 · 12 z 12     Krupky, Kutov, …
  MO20+ · 3 z 3     Elfí přístavy, …
```

- **Klik na dávku** ji přidá do výběru a naloží do formuláře. **Kouzlo si
  vybereš sám** — ze soupisky se nedá poznat, co na kterou zem chceš poslat.
- **Dávky se sčítají**: naklikáš `MO0` + `MO20` i `MO50+` a pošleš je jedním
  sesláním. Vybrané mají ✓, druhý klik dávku zase odebere a nad seznamem je
  **„označit vše"**. Výběr u hráče a dávka z řádků listu se navzájem ruší —
  formulář má jednu sadu zemí.
- **`MO20+`** s plusem znamená odhad: víš, že obrana je aspoň tolik, ale vojsko
  ji může zvednout. Bez plusu je hodnota změřená.
- **Napřed jdou všechny dávky bez plusu** (nulky — země, kde nestojí žádné
  vojsko), pak teprve ty s plusem. Mezi bloky je v okně silnější čára. Uvnitř
  bloku se řadí od nejmenší obrany.
- **Země, kam jde útok** (mezi lomítky), se do dávek nepočítají.
- **Země, na kterou dnes už něco prošlo, se nenaloží a ve výpisu není** — ať
  seznam neroste přes celou obrazovku. Zůstane v počtu `8 z 24` a **klik na ten
  počet ty hotové naloží do buňky ke KONTROLE**; skript u toho upozorní, že se
  na ně nemá kouzlit znovu.
- Odražené seslání se za hotovou práci nepočítá — ta zem v dávce **zůstává**
  a je oranžová. Žlutě je zem, kam letí naše žluté kouzlo: tam se z kouzlení na
  hráče nekouzlí nic.
- Najetím na zem se ukáže **jaká je na ní věž**. Magická centra se podle síly
  vojska poznat nedají, takže si je musíš vytipovat sám.

Když **počet zemí v listu nesedí s mapou**, řekne se to u jména i v okně
s nálezy. Opravit se to nedá — číslo v listu počítá hra a list je společný —
takže je u toho jen ✗.

Po zakouzlení se hráči **dopíše do poznámky**, co kdo odvedl:

```
Donzo - 33 - // - krupky nulky by Gorin (chybí 12 z 15)
konikPD - 15 - /Arratan,…/ - nespa od Kaprika · nespo, K plošně by Gorin
zofrik2 - 15 - // - nespo, krupky nulky by Gorin · K by Kaprik (chybí 1 z 4)
```

Kusy jsou **po lidech**, uvnitř kouzla. Kdo odvedl totéž, stojí za jedním `by`.

Slovo mezi kouzly a `by` říká, **kam to ten člověk poslal**:

- **`nulky`** — všechno od něj padlo do zemí bez vojska,
- **`plošně`** — sám pokryl všechny země, na které se u toho hráče smí kouzlit,
- **nic** — kouzlil i jinam než do nulek, ale ne všude.

Závorka je **jedna na celý řádek** a počítá se společně za všechna kouzla —
krupky i kletba se berou jako „něco tam letělo". Jmenovatel se řídí tím
nejširším sesláním: stačí jedno kouzlo mimo nulky a měří se proti všem zemím,
jinak proti nulkám. Obojí bez zemí, kam jde útok, a bez těch, kam šlo žluté
kouzlo.

**Když nechybí nic, závorka tam není.** To je ta odpověď, kterou chceš vidět
na první pohled.

Odražená seslání se nepropisují. Ruční text aliance zůstává vlevo, oddělený
tečkou — a nesmaže se ani tehdy, když začíná názvem kouzla.

---

## Během dne

Tlačítkem **⟳** si skript načte znovu alianční kouzla a porovná je s listem.
Pod souhrnem pak vidíš **„Aliance: 15 seslání"** a **„Přesunuto: 3 do Zakouzleno"**.

- Co je hotové, přesune do **Zakouzleno**.
- Co neprošlo, nechá v plánu **i s důvodem** — buď síla nesplnila MO z listu,
  nebo se to podle mapy odrazilo.
- Hlídá násobky: `2×nespo` s jedním sesláním **není hotovo**. Rozdělaná práce
  je vidět i v listu — `2×nespo (1 ze 2): Delta` znamená „jedno seslání prošlo,
  jedno zbývá". Poznámka se přepočítává z aliančních kouzel, takže se o půlnoci
  vynuluje sama a nikdo ji nemusí mazat.
- Jedno seslání zaplatí **jen jeden řádek**. Když máš tutéž zem ve dvou
  prioritách (první nespo povinné, druhé když vyjde mana), po jednom zakouzlení
  ti ta druhá zůstane v plánu — správně.

Odkazem **„↩ vrátit do plánu"** jde přesun vzít zpátky.

---

## Kategorie

Pořadí je pevné a nadpis se ukáže jen tam, kde něco je. **Zakouzleno je
zašedlé** — hotová práce nemá tahat oči.

![Sekce Zakouzleno](obrazky/06-po-zakouzleni.png)

| Kategorie | K čemu |
|---|---|
| **Top prio** | řádek s `!` — jde nahoru |
| **Prio 1 – Prio 3** | běžná práce podle důležitosti |
| **Pro jistotu překouzlit s max SK** | jen řádky s `_SKmax`, které dostaly slabý hod. Je to kategorie **na zbytek many**. `_SK39+` sem nepatří: to je tvrdý práh, a co ho nesplní, se vrací do plánu |
| **Zakouzleno** | hotovo |

Sekce se dá psát i malým písmem (`zakouzleno:`), skript si poradí.

---

## Jak psát magic list

Skript si poradí s tím, jak píšou lidi. Tohle je zápis, do kterého to sjednotí:

| Zápis | Znamená |
|---|---|
| `nespo: Alfa,Beta` | seslat nespo na Alfu a Betu |
| `2×nespo: Alfa` | dvakrát nespo na Alfu |
| `nespo_MO20: Alfa` | zem má MO 20, sešli dost silně |
| `nespo_MO20+: Alfa` | MO je aspoň 20 |
| `nespo: Alfa (57),Beta (58)` | MO zvlášť pro každou zem |
| `nespo_neu: Alfa` | neobsazená zem, které se MO **nepodařilo** spočítat — zjisti si ji sám |
| `nespo_MO10_ent: Alfa` | v MO je i **magický háj** (+10 proti červeným kouzlům). **Píše to skript sám** při opravě MO. U tvých zemí se háj nepočítá (viz [Magický háj](#magický-háj-na-tvojí-zemi)); u entí země spojence, který si MO napsal sám (i `MO0`), háj nepřičítá; jinde ho u Entů předpokládá |
| `nespo_SKmax: Alfa` | tohle chce **nejsilnější seslání, co aliance má** |
| `Požeh_SK39+: Alfa` | sešli to **silou aspoň 39** — totéž, jen s číslem místo „co nejvíc". Čte se i `SK39`, `sk 39+`, `SK 39-50` (horní mez se zahodí). Kdo práh nesplní, vrací se do plánu |
| `2×nespo (1 ze 2): Alfa` | z dvojitého seslání je hotové jedno. **Píše to skript sám**, ty to psát nemusíš |
| `! nespo: Alfa` | nejvyšší priorita |
| `spoko OMV: Alfa` | zkratka věže místo čísla (`OSV` 5, `MMV` 20, `OMV` 50) |

Fungují i volnější zápisy — `2x nespo`, `SmD2x`, `nespo MO 10+`, `Dvojnespo`,
`3 SmD`, `2+ SmD`, země napsané před kouzlem i za ním, dvojité mezery za čárkami.

Slovo **„neutrálka"** napsané ručně se zahodí — skript si neobsazenost ověří
z mapy sám a MO dopočítá.

---

## Co skript neumí

- **Nekouzlí sám** a nesahá na herní tlačítko odeslání.
- **Nepamatuje si nic přes přepočet.** Porovnává list s tím, co aliance seslala
  **dneska** — bere to z aliančního seznamu kouzel, který se o půlnoci vynuluje.
  Zpětně nic nedohledá; druhý den se začíná nanovo.
- **Neopravuje chyby zápisu sám** — jen ukáže, kde jsou.
- **U hráčských zemí je dopočet MO nespolehlivý.** Tam platí, co je v listu.
- **Nevidí manu ostatních**, jen jejich zbývající kouzla. Tvoji vlastní manu zná
  a po naložení dávky ti ukáže, kolik zbude.
