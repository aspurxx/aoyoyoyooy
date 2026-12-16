const num = /^\d+$/;
export function problem(status, message) {
  throw Object.assign(new Error(message), { status });
}
const bad = (message) => problem(400, message);
export function detect(ua = '', params = new URLSearchParams(), fallback = null) {
  const fields = {};
  function set(k, value) {
    if (fields[k] !== undefined && fields[k] !== value) bad('Conflicting ' + k);
    fields[k] = value;
  }
  function release(value) {
    const m =
      /^(?:\+\+Fortnite\+)?(?:Release-)?(\d{1,2}(?:\.\d{1,2}){1,2})(?:-(?:CL-)?(\d{5,10}))?$/i.exec(
        value,
      );
    if (!m) bad('Invalid build');
    set('release', m[1]);
    if (m[2]) set('cl', m[2]);
  }
  const marker = /Release-(\d{1,2}(?:\.\d{1,2}){1,2})(?:-(?:CL-)?(\d{5,10}))?(?=$|[\s,;)/-])/i.exec(ua);
  if (marker) release(marker[1] + (marker[2] ? '-' + marker[2] : ''));
  else {
    const compact = /\bFortnite\/(\d{1,2}\.\d{1,2}(?:\.\d+)?)(?=$|[\s,;)-])/i.exec(ua);
    if (compact) release(compact[1]);
  }
  const cl = /(?:CL-?|Fortnite\/)(\d{5,10})\b/i.exec(ua)?.[1];
  if (cl) set('cl', cl);
  for (const [key, value] of params) {
    switch (key.toLowerCase()) {
      case 'build':
      case 'buildversion':
      case 'gameversion':
      case 'release':
        if (num.test(value) && value.length >= 5) set('cl', value);
        else if (num.test(value)) set('season', Number(value));
        else release(value);
        break;
      case 'season':
      case 'seasonnumber':
        if (!/^\d{1,2}$/.test(value)) bad('Invalid season');
        set('season', Number(value));
        break;
      case 'chapter':
        if (!/^[1-5]$/.test(value)) bad('Invalid chapter');
        set('chapter', Number(value));
        break;
      case 'cl':
      case 'changelist':
        if (!/^\d{5,10}$/.test(value)) bad('Invalid changelist');
        set('cl', value);
        break;
    }
  }
  const offsets = [0, 0, 10, 18, 22, 27];
  if (fields.chapter && fields.season && fields.season <= 10) fields.season += offsets[fields.chapter];
  const early = {
    3700114: '1.7.2',
    3724489: '1.8',
    3741772: '1.8.2',
    3807424: '1.11',
    3889387: '2.5',
    4000805: '3.5.1',
    4166199: '4.5',
    9380822: '10.40',
    31511038: '28.30',
  };
  if (!fields.release && early[fields.cl]) fields.release = early[fields.cl];
  if (fields.cl === '31511038' && fields.release !== '28.30') bad('Build does not match changelist');
  const major = Number(fields.release?.split('.')[0] ?? fields.season ?? fallback?.season ?? 0);
  if (!major && !Object.keys(fields).length && !fallback) return null;
  if (major < 1 || major > 32) bad('A supported release or season is required');
  if (fields.season !== undefined && fields.season !== major) bad('Conflicting season');
  const chapter = major <= 10 ? 1 : major <= 18 ? 2 : major <= 22 ? 3 : major <= 27 ? 4 : 5;
  if (fields.chapter && fields.chapter !== chapter) bad('Conflicting chapter');
  if (
    fallback &&
    (major !== fallback.season ||
      (fields.release && fallback.exact && fields.release !== fallback.release) ||
      (fields.cl && fallback.cl && fields.cl !== fallback.cl))
  )
    bad('Session build mismatch');
  return {
    chapter,
    season: major,
    chapterSeason: major - offsets[chapter],
    release: fields.release ?? fallback?.release ?? major + '.00',
    cl: fields.cl ?? fallback?.cl ?? null,
    exact: Boolean(fields.release || fallback?.exact),
    family: chapter === 1 ? 'classic' : 'modern',
  };
}
export const signature = (b) => b.release + '-' + (b.cl ?? 'unknown');
export function agent(b, ua = '') {
  if (!b || (/Release-\d/i.test(ua) && (!b.cl || ua.includes(b.cl)))) return ua;
  return ('Fortnite/++Fortnite+Release-' + b.release + (b.cl ? '-CL-' + b.cl : '') + ' ' + ua).trim();
}
