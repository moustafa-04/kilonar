/**
 * Repairs Arabic text that was UTF-8 but got decoded as GBK (Chinese) on the
 * way, e.g. a Hevy export shared on a Xiaomi phone: "الاثنين" arrives as
 * "丕賱丕孬賳賷賳". Every Arabic letter (2 UTF-8 bytes, lead 0xD8–0xDB) became
 * exactly one GBK character, so each maps straight back.
 */

// GBK decoding of the byte pairs [lead 0xD8–0xDB] × [trail 0x80–0xBF], in that order (generated with Node's TextDecoder('gbk')).
const GBK_ARABIC = '貈貋貍貎貏貐貑貒貓貕貖貗貙貚貛貜貝貞貟負財貢貣貤貥貦貧貨販貪貫責貭亍丌兀丐廿卅丕亘丞鬲孬噩丨禺丿匕乇夭爻卮氐囟胤馗毓睾鼗丶亟鼐乜賭賮賯賰賱賲賳賴賵賶賷賸賹賺賻購賽賾賿贀贁贂贃贄贅贆贇贈贉贊贋贌贍佟佗伲伽佶佴侑侉侃侏佾佻侪佼侬侔俦俨俪俅俚俣俜俑俟俸倩偌俳倬倏趢趤趥趦趧趨趩趪趫趬趭趮趯趰趲趶趷趹趻趽跀跁跂跅跇跈跉跊跍跐跒跓跔凇冖冢冥讠讦讧讪讴讵讷诂诃诋诏诎诒诓诔诖诘诙诜诟诠诤诨诩诮诰诳踿蹃蹅蹆蹌蹍蹎蹏蹐蹓蹔蹕蹖蹗蹘蹚蹛蹜蹝蹞蹟蹠蹡蹢蹣蹤蹥蹧蹨蹪蹫蹮蹱邸邰郏郅邾郐郄郇郓郦郢郜郗郛郫郯郾鄄鄢鄞鄣鄱鄯鄹酃酆刍奂劢劬劭';

const REPAIR = new Map<string, string>();
[...GBK_ARABIC].forEach((char, i) => {
  const lead = 0xd8 + Math.floor(i / 64);
  const trail = 0x80 + (i % 64);
  REPAIR.set(char, String.fromCharCode(((lead & 0x1f) << 6) | (trail & 0x3f)));
});

/** Turns GBK-garbled Arabic back into Arabic; any other text is returned unchanged. */
export function repairGbkArabic(text: string): string {
  let changed = false;
  let out = '';
  for (const char of text) {
    const fixed = REPAIR.get(char);
    if (fixed !== undefined) changed = true;
    out += fixed ?? char;
  }
  return changed ? out : text;
}
