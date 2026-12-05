const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Safari/537.36';

const DEFAULT_SETTINGS = {
  cookie: '',
  wecomWebhook: '',
  webdavUrl: '',
  webdavUser: '',
  webdavPass: '',
  downloadApi: 'https://bili.kedaya.gq/api/download?url=',
  rsshubBase: 'https://rsshub.liumingye.cn',
  intervalMinutes: 5,
  notifyOnFirstRun: false,
  parseApiBase: 'https://bili.kedaya.gq/api?url=',
  parseWebdavUrl: 'https://alistv6.zjftsl.cf/dav/天翼/我的视频/视频/哔哩哔哩',
  parseWebdavUser: '',
  parseWebdavPass: '',
  parseDefaultFolder: '默认',
  webdavDefaultFolder: '默认',
  logWebdavUrl: '',
  successLogWebdavUrl: '',
  // 单个视频“下载+上传”总耗时上限（分钟）。Cloudflare Worker 定时触发有运行时长限制（付费 15 分钟），
  // 下载接口太慢时很容易被平台掐断，与其被莫名中止，不如到点明确失败并提示。
  maxStreamMinutes: 12,
  // 单个视频大小上限（MB），0 = 不限制。超过则跳过下载并在通知中说明，避免慢速接口长时间占用。
  maxDownloadMB: 50,
  // 动态数据源：direct = 直连B站API优先（延迟低，默认）；rss = RSSHub优先（旧方式）
  dynamicSource: 'direct',
  // API代理：B站API请求改走该地址（如 Vercel bilidown 的 /api/api，自带WBI签名/UA轮换/匿名Cookie/412重试）。
  // Cloudflare Worker 出口 IP 常被B站风控(-412)，走代理可绕过；留空 = 不使用代理，直连B站。
  apiProxyBase: 'https://bili.zjf.us.ci',
  // 上传方式：webdav = WebDAV（默认）；c189 = 天翼云盘直传（更稳，commit 成功即确定成功）
  uploadTarget: 'webdav',
  // 天翼云盘：浏览器登录 cloud.189.cn 后复制的整串 Cookie（SSO 会话，用于换取上传会话并自动续签）
  c189Cookie: '',
  // 天翼云盘目标目录 ID（'-11' = 个人云主目录）；目标目录下存在同名UP主文件夹时优先上传到该子目录
  c189DirId: '-11',
  c189DirPath: '',
  // 天翼云盘默认目录：无同名UP主文件夹时的落点；留空 = 传到目标目录根
  c189FallbackDirId: '',
  c189FallbackDirPath: '',
  ups: []
};

const MD5_K = [
  0xd76aa478,0xe8c7b756,0x242070db,0xc1bdceee,0xf57c0faf,0x4787c62a,0xa8304613,0xfd469501,
  0x698098d8,0x8b44f7af,0xffff5bb1,0x895cd7be,0x6b901122,0xfd987193,0xa679438e,0x49b40821,
  0xf61e2562,0xc040b340,0x265e5a51,0xe9b6c7aa,0xd62f105d,0x02441453,0xd8a1e681,0xe7d3fbc8,
  0x21e1cde6,0xc33707d6,0xf4d50d87,0x455a14ed,0xa9e3e905,0xfcefa3f8,0x676f02d9,0x8d2a4c8a,
  0xfffa3942,0x8771f681,0x6d9d6122,0xfde5380c,0xa4beea44,0x4bdecfa9,0xf6bb4b60,0xbebfbc70,
  0x289b7ec6,0xeaa127fa,0xd4ef3085,0x04881d05,0xd9d4d039,0xe6db99e5,0x1fa27cf8,0xc4ac5665,
  0xf4292244,0x432aff97,0xab9423a7,0xfc93a039,0x655b59c3,0x8f0ccc92,0xffeff47d,0x85845dd1,
  0x6fa87e4f,0xfe2ce6e0,0xa3014314,0x4e0811a1,0xf7537e82,0xbd3af235,0x2ad7d2bb,0xeb86d391
];
const MD5_S = [
  7,12,17,22,7,12,17,22,7,12,17,22,7,12,17,22,
  5,9,14,20,5,9,14,20,5,9,14,20,5,9,14,20,
  4,11,16,23,4,11,16,23,4,11,16,23,4,11,16,23,
  6,10,15,21,6,10,15,21,6,10,15,21,6,10,15,21
];
const MIXIN_TAB = [46,47,18,2,53,8,23,32,15,50,10,31,58,3,45,35,27,43,5,49,33,9,42,19,29,28,14,39,12,38,41,13,37,48,7,16,24,55,40,61,26,17,0,1,60,51,30,4,22,25,54,21,56,59,6,63,57,62,11,36,20,34,44,52];

function json(data, status) {
  return new Response(JSON.stringify(data), {
    status: status || 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type'
    }
  });
}

function html(str) {
  return new Response(str, { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate' } });
}

function rotl(x, c) { return ((x << c) | (x >>> (32 - c))) >>> 0; }

function md5(str) {
  const bytes = new TextEncoder().encode(String(str));
  const len = bytes.length;
  const total = (((len + 8) >> 6) + 1) * 64;
  const buf = new Uint8Array(total);
  buf.set(bytes);
  buf[len] = 0x80;
  const dv = new DataView(buf.buffer);
  dv.setUint32(total - 8, (len * 8) >>> 0, true);
  dv.setUint32(total - 4, Math.floor((len * 8) / 0x100000000), true);
  let a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
  for (let i = 0; i < total; i += 64) {
    const M = new Uint32Array(16);
    for (let j = 0; j < 16; j++) M[j] = dv.getUint32(i + j * 4, true);
    let A = a0, B = b0, C = c0, D = d0;
    for (let j = 0; j < 64; j++) {
      let F, g;
      if (j < 16) { F = (B & C) | ((~B) & D); g = j; }
      else if (j < 32) { F = (D & B) | ((~D) & C); g = (5 * j + 1) % 16; }
      else if (j < 48) { F = B ^ C ^ D; g = (3 * j + 5) % 16; }
      else { F = C ^ (B | (~D)); g = (7 * j) % 16; }
      F = (F + A + MD5_K[j] + M[g]) >>> 0;
      A = D; D = C; C = B;
      B = (B + rotl(F, MD5_S[j])) >>> 0;
    }
    a0 = (a0 + A) >>> 0; b0 = (b0 + B) >>> 0; c0 = (c0 + C) >>> 0; d0 = (d0 + D) >>> 0;
  }
  const out = new Uint8Array(16);
  const odv = new DataView(out.buffer);
  odv.setUint32(0, a0, true); odv.setUint32(4, b0, true); odv.setUint32(8, c0, true); odv.setUint32(12, d0, true);
  let hex = '';
  for (let i = 0; i < 16; i++) hex += ('0' + out[i].toString(16)).slice(-2);
  return hex;
}

function biliHeaders(cookie, referer) {
  return {
    'User-Agent': UA,
    'Referer': referer || 'https://www.bilibili.com/',
    'Accept': 'application/json, text/plain, */*',
    'Cookie': cookie || ''
  };
}

async function getFingerCookie(cookie) {
  const old = String(cookie || '');
  try {
    const resp = await fetch('https://api.bilibili.com/x/frontend/finger/spi', {
      headers: {
        'User-Agent': UA,
        'Referer': 'https://www.bilibili.com/',
        'Accept': 'application/json, text/plain, */*'
      }
    });
    const j = await resp.json();
    const b3 = j && j.data && j.data.b_3 ? String(j.data.b_3) : '';
    const b4 = j && j.data && j.data.b_4 ? String(j.data.b_4) : '';
    const parts = [];
    if (b3 && old.indexOf('buvid3=') < 0) parts.push('buvid3=' + b3);
    if (b4 && old.indexOf('buvid4=') < 0) parts.push('buvid4=' + b4);
    if (!parts.length) return old;
    return old ? old + '; ' + parts.join('; ') : parts.join('; ');
  } catch (e) {
    return old;
  }
}

function stripRssHtml(s){ return String(s || '').replace(/<[^>]*>/g, ''); }

function getApiProxy(settings) {
  return String(settings && settings.apiProxyBase || '').trim().replace(/\/+$/, '');
}
// B站API请求：配置了 API代理 时走代理（Vercel bilidown 的 /api/api，自带WBI签名/UA轮换/匿名Cookie/412重试），
// 否则直连。Cookie 通过 X-Bili-Cookie 请求头传给代理，避免出现在 URL 里被 Vercel 日志记录。
async function biliApiFetch(url, cookie, settings, referer) {
  var proxy = getApiProxy(settings);
  if (!proxy) {
    return fetch(url, { headers: biliHeaders(cookie, referer) });
  }
  return fetch(proxy + '/api/api?url=' + encodeURIComponent(url), {
    headers: { 'User-Agent': UA, 'Accept': 'application/json, text/plain, */*', 'X-Bili-Cookie': cookie || '' }
  });
}
function decodeXmlEntities(s){ return String(s || '').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&amp;/g,'&'); }
function extractBvid(s){ var m = String(s || '').match(/(BV[0-9A-Za-z]+)/); return m ? m[1] : ''; }
function parseRssItems(xml){
  var out = [];
  var raw = String(xml || '');
  var pieces = raw.split('<item');
  for (var i = 1; i < pieces.length; i++){
    var chunk = pieces[i];
    var gt = chunk.indexOf('>');
    if (gt < 0) continue;
    chunk = chunk.slice(gt + 1);
    var close = chunk.indexOf('</item>');
    if (close >= 0) chunk = chunk.slice(0, close);
    function readTag(tag){
      var open = '<' + tag;
      var start = chunk.indexOf(open);
      if (start < 0) return '';
      var tail = chunk.slice(start);
      var endTag = '</' + tag + '>';
      var bodyStart = tail.indexOf('>');
      var bodyEnd = tail.indexOf(endTag);
      if (bodyStart < 0 || bodyEnd < 0) return '';
      return tail.slice(bodyStart + 1, bodyEnd);
    }
    out.push({ title: readTag('title'), link: readTag('link'), guid: readTag('guid'), description: readTag('description'), pubDate: readTag('pubDate'), author: readTag('author') });;
  }
  return out;
}

var preferredRsshubBase = '';
var lastPersistedRsshub = '';

function getRsshubBases(raw) {
  var s = String(raw || DEFAULT_SETTINGS.rsshubBase || '');
  var parts = s.split(/[\r\n,]+/);
  var out = [];
  for (var i = 0; i < parts.length; i++) {
    var b = String(parts[i] || '').trim();
    while (b.slice(-1) === '/') b = b.slice(0, -1);
    if (b && /^https?:\/\//i.test(b) && out.indexOf(b) < 0) out.push(b);
  }
  if (preferredRsshubBase) {
    var preferredIndex = out.indexOf(preferredRsshubBase);
    if (preferredIndex > 0) {
      out.splice(preferredIndex, 1);
      out.unshift(preferredRsshubBase);
    }
  }
  return out;
}

async function updatePreferredRsshub(env, base) {
  if (!base) return;
  var clean = String(base).replace(/\/+$/, '');
  if (clean === preferredRsshubBase) return;
  preferredRsshubBase = clean;
  // 只把“当前可用实例”记录到 D1（每个 isolate 只在真正变化时写一次），
  // 不再回写 KV settings，避免每次检查都产生 KV 写入。
  if (env && env.BILI_MONITOR_D1 && clean !== lastPersistedRsshub) {
    try {
      await d1StatePut(env, 'preferredRsshub', clean);
      lastPersistedRsshub = clean;
    } catch (e) {}
  }
}

function cleanRssText(s){var str=String(s||'').trim();var cdata=str.match(/<!\[CDATA\[([\s\S]*?)\]\]>/);if(cdata)str=cdata[1].trim();return decodeXmlEntities(stripRssHtml(str)).replace(/\s+/g,' ').trim();}
async function fetchRssVideos(mid, rawBases, env){
  var bases = getRsshubBases(rawBases);
  if (!bases.length) throw new Error('未配置RSSHub地址');
  var lastErr = '';
  for (var i = 0; i < bases.length; i++){
    var root = bases[i];
    try {
      var url = root + '/bilibili/user/video/' + encodeURIComponent(String(mid));
      var resp = await fetch(url, { headers: { 'User-Agent': UA, 'Accept': 'application/rss+xml, application/xml, text/xml, */*' } });
      if (!resp.ok) throw new Error('RSSHub HTTP ' + resp.status);
      var xml = await resp.text();
      var items = parseRssItems(xml);
      var vlist = [];
      for (var k = 0; k < items.length; k++){
        var bvid = extractBvid(items[k].link || items[k].guid);
        if (!bvid) continue;
        var vTitle = cleanRssText(items[k].title);
        // 部分 RSSHub 实例的 item 标题为空或直接是 BV 号，此时退回描述文本，避免前端只显示 BV 号
        if (!vTitle || vTitle === bvid) {
          var vDesc = cleanRssText(items[k].description);
          if (vDesc) vTitle = vDesc.slice(0, 120);
        }
        vlist.push({ bvid: bvid, title: vTitle || bvid, created: 0, author: '' });
      }
      if (!vlist.length) throw new Error('RSSHub未解析到视频');
      await updatePreferredRsshub(env, root);
      return { base: root, data: { code: 0, message: '0', data: { list: { vlist: vlist } } } };
    } catch (e) {
      lastErr = String(e && e.message || e);
      // 子请求配额耗尽时再试只会继续烧配额并拖垮同一调用里的后续 UP，立即中止。
      if (lastErr.indexOf('Too many subrequests') >= 0) break;
    }
  }
  throw new Error('所有RSSHub实例均不可用，最后错误：' + lastErr);
}
async function fetchRssDynamics(mid, rawBases, env){
  var bases = getRsshubBases(rawBases);
  if (!bases.length) throw new Error('未配置RSSHub地址');
  var lastErr = '';
  for (var i = 0; i < bases.length; i++){
    var root = bases[i];
    try {
      var url = root + '/bilibili/user/dynamic/' + encodeURIComponent(String(mid));
      var resp = await fetch(url, { headers: { 'User-Agent': UA, 'Accept': 'application/rss+xml, application/xml, text/xml, */*' } });
      if (!resp.ok) throw new Error('RSSHub HTTP ' + resp.status);
      var xml = await resp.text();
      var rssItems = parseRssItems(xml);
      var items = [];
      for (var k = 0; k < rssItems.length; k++){
        var link = rssItems[k].link || rssItems[k].guid || '';
var desc = rssItems[k].description || '';
// 优先取 t.bilibili.com 后面的数字动态ID；取不到时退回 link/guid 原文，
// 否则 id 为空会让 next.dyn 一直无法落库，每轮都被当成"首次解析"而永远检测不到更新。
var idMatch = String(link).match(/([0-9]{6,})/);
var id = idMatch ? idMatch[1] : String(link || rssItems[k].guid || '').trim();
var bvid = extractBvid(desc) || extractBvid(rssItems[k].title || '') || extractBvid(link);
var text = decodeXmlEntities(stripRssHtml(desc || rssItems[k].title || ''));
var title = decodeXmlEntities(stripRssHtml(rssItems[k].title || ''));
var archive = null;
if (bvid) archive = { bvid: bvid, title: title || bvid };
items.push({ id_str: id, id: id, type: '动态', modules: { module_author: { name: decodeXmlEntities(rssItems[k].author || '') }, module_dynamic: { desc: { text: text }, major: { archive: archive } } } });      }
      if (!items.length) throw new Error('RSSHub未解析到动态');
      await updatePreferredRsshub(env, root);
      return { base: root, data: { code: 0, message: '0', data: { items: items } } };
    } catch (e) {
      lastErr = String(e && e.message || e);
      // 子请求配额耗尽时立即中止，避免拖垮同一调用里的后续 UP。
      if (lastErr.indexOf('Too many subrequests') >= 0) break;
    }
  }
  throw new Error('所有RSSHub实例均不可用，最后错误：' + lastErr);
}

function getMixinKey(orig) {
  return MIXIN_TAB.map(function (i) { return orig[i]; }).join('').slice(0, 32);
}

async function getWbiKeys(cookie, settings) {
  const resp = await biliApiFetch('https://api.bilibili.com/x/web-interface/nav', cookie, settings, 'https://www.bilibili.com/');
  const data = await resp.json();
  const wbi = data && data.data && data.data.wbi_img;
  if (!wbi || !wbi.img_url || !wbi.sub_url) throw new Error('获取WBI密钥失败，Cookie可能无效');
  return {
    img: wbi.img_url.split('/').pop().split('.')[0],
    sub: wbi.sub_url.split('/').pop().split('.')[0]
  };
}

function encodeWbi(params, mixinKey) {
  const all = Object.assign({}, params, { wts: Math.round(Date.now() / 1000) });
  const keys = Object.keys(all).sort();
  const parts = keys.map(function (k) {
    const val = String(all[k]).replace(/[!'()*]/g, '');
    return encodeURIComponent(k) + '=' + encodeURIComponent(val);
  });
  const query = parts.join('&');
  return query + '&w_rid=' + md5(query + mixinKey);
}

async function fetchVideos(mid, cookie, rsshubBase, env, upName, settings, stats) {
  var diag = [];
  var proxy = getApiProxy(settings);
  const cookie2 = await getFingerCookie(cookie);
  const params = { mid: String(mid), ps: '10', pn: '1', tid: '0', keyword: '', order: 'pubdate' };
  const rawQuery = 'mid=' + encodeURIComponent(String(mid)) + '&ps=10&pn=1&tid=0&keyword=&order=pubdate';
  // WBI 签名始终在 Worker 侧完成（密钥经代理获取），代理只负责换 IP + 透传 Cookie；
  // 已签名 URL 传给代理时代理不会再重签（bilidown 已支持）。
  var sourceLabel = proxy ? '代理API(Vercel)' : '直连API(WBI)';
  try {
    const keys = await getWbiKeys(cookie2, settings);
    const mixin = getMixinKey(keys.img + keys.sub);
    const query = encodeWbi(params, mixin);
    const resp = await biliApiFetch('https://api.bilibili.com/x/space/wbi/arc/search?' + query, cookie2, settings, 'https://space.bilibili.com/' + String(mid) + '/video');
    const data = await resp.json();
    if (data && data.code === 0 && data.data && data.data.list && data.data.list.vlist && data.data.list.vlist.length) {
      if (stats) stats.video[sourceLabel] = (stats.video[sourceLabel] || 0) + 1;
      return data;
    }
    diag.push(sourceLabel + ' code=' + (data && data.code) + ' ' + (data && data.message || ''));
  } catch (e) {
    diag.push(sourceLabel + '异常：' + String(e && e.message || e));
  }
  try {
    const query = rawQuery;
    const resp = await biliApiFetch('https://api.bilibili.com/x/space/arc/search?' + query, cookie2, settings, 'https://space.bilibili.com/' + String(mid) + '/video');
    const data = await resp.json();
    var label2 = proxy ? '代理API' : '直连API';
    if (data && data.code === 0 && data.data && data.data.list && data.data.list.vlist && data.data.list.vlist.length) {
      if (stats) stats.video[label2] = (stats.video[label2] || 0) + 1;
      return data;
    }
    diag.push(label2 + ' code=' + (data && data.code) + ' ' + (data && data.message || ''));
  } catch (e) {
    diag.push((proxy ? '代理API' : '直连API') + '异常：' + String(e && e.message || e));
  }
  try {
    var rssRes = await fetchRssVideos(mid, rsshubBase, env);
    if (stats) {
      stats.video['RSSHub(降级)'] = (stats.video['RSSHub(降级)'] || 0) + 1;
      stats.fallbacks.push({ up: upName || mid, kind: '视频', reason: diag.join('；') });
    }
    return rssRes.data;
  } catch (e) {
    diag.push('RSSHub：' + String(e && e.message || e));
    if (stats) stats.fallbacks.push({ up: upName || mid, kind: '视频', reason: diag.join('；') });
    throw new Error('视频获取失败（' + diag.join('；') + '）');
  }
}

async function fetchDynamics(mid, cookie, rsshubBase, env, settings, upName, stats) {
  // settings.dynamicSource: 'direct'（默认）= 直连B站API优先，延迟低；'rss' = 旧方式，RSSHub优先。
  // 配置了 API代理 时，直连请求走代理（Vercel bilidown，自带匿名Cookie/UA轮换/412重试）。
  // 无论哪种模式，失败都会自动降级到另一种数据源，最后再兜底重试一次 RSS。
  var diag = [];
  var cookie2 = null;
  var proxy = getApiProxy(settings);
  async function tryDirect() {
    const url = 'https://api.bilibili.com/x/polymer/web-dynamic/v1/feed/space?host_mid=' + encodeURIComponent(String(mid)) + '&timezone_offset=-480&features=itemOpusStyle';
    var sourceLabel = '直连API';
    var resp;
    if (proxy) {
      sourceLabel = '代理API(Vercel)';
      resp = await fetch(proxy + '/api/api?url=' + encodeURIComponent(url), { headers: { 'User-Agent': UA, 'Accept': 'application/json, text/plain, */*', 'X-Bili-Cookie': cookie || '' } });
    } else {
      if (!cookie2) cookie2 = await getFingerCookie(cookie);
      resp = await fetch(url, { headers: biliHeaders(cookie2, 'https://space.bilibili.com/' + String(mid) + '/dynamic') });
    }
    const data = await resp.json();
    if (data && data.code === 0 && data.data && data.data.items && data.data.items.length) {
      if (stats) stats.dyn[sourceLabel] = (stats.dyn[sourceLabel] || 0) + 1;
      return data;
    }
    diag.push(sourceLabel + ' code=' + (data && data.code) + ' ' + (data && data.message || ''));
    return null;
  }
  async function tryRss() {
    var rssRes = await fetchRssDynamics(mid, rsshubBase, env);
    if (rssRes && rssRes.data && rssRes.data.data && rssRes.data.data.items) {
      if (stats) {
        stats.dyn['RSSHub(降级)'] = (stats.dyn['RSSHub(降级)'] || 0) + 1;
        stats.fallbacks.push({ up: upName || mid, kind: '动态', reason: diag.join('；') });
      }
      return rssRes.data;
    }
    return null;
  }
  var directFirst = (settings && settings.dynamicSource) !== 'rss';
  var attempts = directFirst ? [tryDirect, tryRss] : [tryRss, tryDirect];
  for (var i = 0; i < attempts.length; i++) {
    try {
      var got = await attempts[i]();
      if (got) return got;
    } catch (e) {
      diag.push((attempts[i] === tryDirect ? '直连API异常：' : 'RSSHub：') + String(e && e.message || e));
    }
  }
  try {
    var fallbackRss = await fetchRssDynamics(mid, rsshubBase, env);
    if (stats) {
      stats.dyn['RSSHub(兜底)'] = (stats.dyn['RSSHub(兜底)'] || 0) + 1;
      stats.fallbacks.push({ up: upName || mid, kind: '动态', reason: diag.join('；') });
    }
    return fallbackRss.data;
  } catch (e) {
    diag.push('RSS兜底重试：' + String(e && e.message || e));
    if (stats) stats.fallbacks.push({ up: upName || mid, kind: '动态', reason: diag.join('；') });
    throw new Error('动态获取失败（' + diag.join('；') + '）');
  }
}async function kvGet(env, key, def) {
  try {
    const raw = await env.BILI_MONITOR_KV.get(key);
    return raw ? JSON.parse(raw) : def;
  } catch (e) {
    return def;
  }
}

async function kvPut(env, key, val) {
  await env.BILI_MONITOR_KV.put(key, JSON.stringify(val));
}

var d1StateReady = false;
async function initD1State(env) {
  if (!env.BILI_MONITOR_D1) throw new Error('未绑定 BILI_MONITOR_D1');
  if (d1StateReady) return;
  await env.BILI_MONITOR_D1.exec("CREATE TABLE IF NOT EXISTS bili_monitor_state (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT DEFAULT (datetime('now')))");
  d1StateReady = true;
}

async function d1StateGet(env, key) {
  if (!env.BILI_MONITOR_D1) return undefined;
  try {
    await initD1State(env);
    var row = await env.BILI_MONITOR_D1.prepare('SELECT value FROM bili_monitor_state WHERE key = ?').bind(String(key)).first();
    return row ? String(row.value) : undefined;
  } catch (e) {
    return undefined;
  }
}

async function d1StatePut(env, key, val) {
  if (!env.BILI_MONITOR_D1) return false;
  try {
    await initD1State(env);
    await env.BILI_MONITOR_D1.prepare("INSERT INTO bili_monitor_state (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')").bind(String(key), JSON.stringify(val)).run();
    return true;
  } catch (e) {
    return false;
  }
}

async function stateGet(env, key, def) {
  if (env.BILI_MONITOR_D1) {
    var raw = await d1StateGet(env, key);
    if (raw !== undefined) {
      try { return JSON.parse(raw); } catch (e) { return raw; }
    }
    return def;
  }
  return kvGet(env, key, def);
}

async function statePut(env, key, val) {
  // 绑定了 D1 时只写 D1：绝不能回退到 KV，否则 KV 免费额度会被高频状态写爆。
  if (env.BILI_MONITOR_D1) {
    var ok = await d1StatePut(env, key, val);
    if (!ok) throw new Error('D1 状态写入失败：' + key);
    return;
  }
  await kvPut(env, key, val);
}

async function getSettings(env) {
  const s = await kvGet(env, 'settings', DEFAULT_SETTINGS);
  const merged = Object.assign({}, DEFAULT_SETTINGS, s);
  // 复制一份数组，避免直接改到 DEFAULT_SETTINGS.ups 这个模块级共享对象
  merged.ups = Array.isArray(merged.ups) ? merged.ups.slice() : [];
  merged.intervalMinutes = Number(merged.intervalMinutes) || 5;
  // 大小上限归一化：0 = 不限制；旧默认值 30 迁移到 50（30 从未在旧 UI 中暴露过，视为历史默认）
  merged.maxDownloadMB = Number(merged.maxDownloadMB);
  if (isNaN(merged.maxDownloadMB) || merged.maxDownloadMB === 30) merged.maxDownloadMB = 50;
  if (merged.maxDownloadMB < 0) merged.maxDownloadMB = 0;
  merged.maxStreamMinutes = Number(merged.maxStreamMinutes) || 12;
  merged.dynamicSource = (merged.dynamicSource === 'rss') ? 'rss' : 'direct';
  merged.apiProxyBase = String(merged.apiProxyBase || '').trim().replace(/\/+$/, '');
  merged.uploadTarget = (merged.uploadTarget === 'c189') ? 'c189' : 'webdav';
  merged.c189Cookie = String(merged.c189Cookie || '').trim();
  merged.c189DirId = String(merged.c189DirId || '').trim() || '-11';
  merged.c189DirPath = String(merged.c189DirPath || '');
  merged.c189FallbackDirId = String(merged.c189FallbackDirId || '').trim();
  merged.c189FallbackDirPath = String(merged.c189FallbackDirPath || '');
  return merged;
}

async function saveSettings(env, input) {
  const next = Object.assign({}, DEFAULT_SETTINGS, input);
  const prev = await getSettings(env);
  if (!Array.isArray(next.ups)) {
    // 前端没有传 ups（例如设置还没加载完就点了保存）时，保留原有 UP 主列表，避免被清空
    next.ups = Array.isArray(prev.ups) ? prev.ups : [];
  }
  next.intervalMinutes = Number(next.intervalMinutes) || 5;
  next.maxDownloadMB = Number(next.maxDownloadMB);
  if (isNaN(next.maxDownloadMB) || next.maxDownloadMB === 30) next.maxDownloadMB = 50;
  if (next.maxDownloadMB < 0) next.maxDownloadMB = 0;
  next.maxStreamMinutes = Number(next.maxStreamMinutes) || 12;
  next.dynamicSource = (next.dynamicSource === 'rss') ? 'rss' : 'direct';
  next.apiProxyBase = String(next.apiProxyBase || '').trim().replace(/\/+$/, '');
  next.uploadTarget = (next.uploadTarget === 'c189') ? 'c189' : 'webdav';
  next.c189Cookie = String(next.c189Cookie || '').trim();
  next.c189DirId = String(next.c189DirId || '').trim() || '-11';
  next.c189DirPath = String(next.c189DirPath || '');
  next.c189FallbackDirId = String(next.c189FallbackDirId || '').trim();
  next.c189FallbackDirPath = String(next.c189FallbackDirPath || '');
  // 内容完全一致时不写 KV：避免重复点击“保存”白白消耗 KV 写入额度。
  if (JSON.stringify(next) === JSON.stringify(prev)) return prev;
  await kvPut(env, 'settings', next);
  return next;
}

async function webdavFetchLogged(rawUrl, method, authHeader, body) {
  var baseHeaders = { 'User-Agent': UA };
  if (authHeader) baseHeaders['Authorization'] = authHeader;
  if (body !== undefined) { baseHeaders['Content-Type'] = 'application/json; charset=utf-8'; }
  var resp = await fetch(rawUrl, { method: method, headers: baseHeaders, body: body, redirect: 'manual' });
  if (resp.status >= 300 && resp.status < 400) {
    var location = resp.headers.get('location');
    if (location) {
      var followHeaders = { 'User-Agent': UA };
      if (body !== undefined) { followHeaders['Content-Type'] = 'application/json; charset=utf-8'; }
      resp = await fetch(new URL(location, rawUrl).toString(), { method: method, headers: followHeaders, body: body, redirect: 'follow' });
    }
  }
  return resp;
}

async function getLogsFromWebdav(settings) {
  if (!settings || !settings.logWebdavUrl) return [];
  var logUser = settings.logWebdavUser || settings.webdavUser || '';
  var logPass = settings.logWebdavPass || settings.webdavPass || '';
  var authHeader = (logUser && logPass) ? ('Basic ' + base64Encode(logUser + ':' + logPass)) : '';
  var logUrl = encodeURI(settings.logWebdavUrl);
  var resp = await webdavFetchLogged(logUrl, 'GET', authHeader);
  if (resp.status === 404) return [];
  if (!resp.ok) {
    var errText = '';
    try { errText = String(await resp.text()).slice(0, 400); } catch (e) {}
    throw new Error('读取日志失败 HTTP ' + resp.status + errText);
  }
  var text = await resp.text();
  if (!text || !text.trim()) return [];
  try { var j = JSON.parse(text); return Array.isArray(j) ? j : []; } catch (e) { return []; }
}

async function saveLogsToWebdav(settings, logs) {
  if (!settings || !settings.logWebdavUrl) return false;
  var logUser = settings.logWebdavUser || settings.webdavUser || '';
  var logPass = settings.logWebdavPass || settings.webdavPass || '';
  var authHeader = (logUser && logPass) ? ('Basic ' + base64Encode(logUser + ':' + logPass)) : '';
  var logUrl = encodeURI(settings.logWebdavUrl);
  var resp = await webdavFetchLogged(logUrl, 'PUT', authHeader, JSON.stringify(logs));
  if (resp.status === 405 || resp.status === 409) return true;
  if (!resp.ok) {
    var errText = '';
    try { errText = String(await resp.text()).slice(0, 400); } catch (e) {}
    throw new Error('日志写入 WebDAV 失败 HTTP ' + resp.status + errText);
  }
  return true;
}

async function appendSuccessLogToWebdav(settings, entry) {
  if (!settings || !settings.successLogWebdavUrl) return false;
  var logUser = settings.logWebdavUser || settings.webdavUser || '';
  var logPass = settings.logWebdavPass || settings.webdavPass || '';
  var authHeader = (logUser && logPass) ? ('Basic ' + base64Encode(logUser + ':' + logPass)) : '';
  var logUrl = encodeURI(settings.successLogWebdavUrl);
  var logs = [];
  try {
    var getResp = await webdavFetchLogged(logUrl, 'GET', authHeader);
    if (getResp.ok) {
      var text = await getResp.text();
      try {
        var parsed = text && text.trim() ? JSON.parse(text) : [];
        if (Array.isArray(parsed)) logs = parsed;
      } catch (e) { logs = []; }
    }
  } catch (e) {}
  logs.unshift({
    t: Date.now(),
    type: 'download_success',
    mid: entry.mid || '',
    upName: entry.upName || '',
    title: entry.title || '',
    bvid: entry.bvid || '',
    videoUrl: entry.videoUrl || '',
    webdavPath: entry.webdavPath || '',
    message: entry.message || ''
  });
  if (logs.length > 300) logs.length = 300;
  var putResp = await webdavFetchLogged(logUrl, 'PUT', authHeader, JSON.stringify(logs));
  if (putResp.status === 405 || putResp.status === 409) return true;
  if (!putResp.ok) {
    var putErr = '';
    try { putErr = String(await putResp.text()).slice(0, 400); } catch (e) {}
    throw new Error('下载成功日志写入失败 HTTP ' + putResp.status + putErr);
  }
  return true;
}

var d1LogsReady = false;
async function initD1Logs(env) {
  if (!env.BILI_MONITOR_D1) throw new Error('未绑定 BILI_MONITOR_D1');
  if (d1LogsReady) return;
  await env.BILI_MONITOR_D1.exec('CREATE TABLE IF NOT EXISTS bili_monitor_logs (id INTEGER PRIMARY KEY AUTOINCREMENT, t INTEGER NOT NULL, level TEXT NOT NULL, msg TEXT NOT NULL, created_at TEXT DEFAULT (datetime(\'now\')))');
  d1LogsReady = true;
}
function logDate(t) { return new Date(Number(t) + 8 * 3600000).toISOString().slice(0, 10); }
function getLogDates(logs) { var seen = {}; var out = []; (logs||[]).forEach(function(x){ var d=logDate(x.t); if(d&&!seen[d]){ seen[d]=1; out.push(d); } }); return out.sort().reverse(); }
async function getLogDatesD1(env, cutoff) {
  var r = await env.BILI_MONITOR_D1.prepare("SELECT DISTINCT strftime('%Y-%m-%d', (t / 1000) + 28800, 'unixepoch') AS d FROM bili_monitor_logs WHERE t >= ? ORDER BY d DESC").bind(cutoff).all();
  return (r.results || []).map(function (x) { return String(x.d || ''); }).filter(Boolean);
}
async function getLogsFromD1(env, date) {
  await initD1Logs(env);
  var cutoff = Date.now() - 3 * 24 * 60 * 60 * 1000;
  var dates = await getLogDatesD1(env, cutoff);
  var day = String(date || '').trim() || dates[0] || '';
  if (!day) return { logs: [], dates: dates };
  var start = Date.parse(day + 'T00:00:00+08:00');
  if (!isFinite(start)) start = cutoff;
  var end = start + 24 * 60 * 60 * 1000;
  var r = await env.BILI_MONITOR_D1.prepare('SELECT t, level, msg FROM bili_monitor_logs WHERE t >= ? AND t < ? ORDER BY id DESC LIMIT 300').bind(start, end).all();
  var logs = (r.results || []).map(function(x){ return { t: Number(x.t), level: x.level || 'info', msg: String(x.msg || '') }; });
  return { logs: logs, dates: dates };
}
async function saveLogsToD1(env, logs) {
  await initD1Logs(env);
  var db = env.BILI_MONITOR_D1;
  for (var i=0;i<logs.length;i++) {
    var it = logs[i];
    await db.prepare('INSERT INTO bili_monitor_logs (t, level, msg) VALUES (?, ?, ?)').bind(Number(it.t)||Date.now(), String(it.level||'info'), String(it.msg||'')).run();
  }
}
// 只保留最近三天日志；由定时检查统一调用，避免每条日志都触发一次清理
async function pruneLogsD1(env) {
  if (!env.BILI_MONITOR_D1) return;
  try {
    await initD1Logs(env);
    await env.BILI_MONITOR_D1.prepare('DELETE FROM bili_monitor_logs WHERE t < ?').bind(Date.now() - 3 * 24 * 60 * 60 * 1000).run();
  } catch (e) {}
}
async function clearLogsFromD1(env) {
  await initD1Logs(env);
  await env.BILI_MONITOR_D1.exec('DELETE FROM bili_monitor_logs');
}
var d1DownloadsReady = false;
async function initDownloadSuccessD1(env) {
  if (!env.BILI_MONITOR_D1) throw new Error("未绑定 BILI_MONITOR_D1");
  if (d1DownloadsReady) return;
  await env.BILI_MONITOR_D1.exec("CREATE TABLE IF NOT EXISTS bili_monitor_downloads (id INTEGER PRIMARY KEY AUTOINCREMENT, t INTEGER NOT NULL, mid TEXT NOT NULL, upName TEXT NOT NULL, bvid TEXT NOT NULL, title TEXT NOT NULL, videoUrl TEXT NOT NULL, webdavPath TEXT NOT NULL, created_at TEXT DEFAULT (datetime('now')))");
  d1DownloadsReady = true;
}
async function getDownloadSuccessD1(env) {
  await initDownloadSuccessD1(env);
  var r = await env.BILI_MONITOR_D1.prepare('SELECT id, t, mid, upName, bvid, title, videoUrl, webdavPath FROM bili_monitor_downloads ORDER BY id DESC LIMIT 500').all();
  return (r.results || []).map(function(x){ return { id: Number(x.id), t: Number(x.t), mid: String(x.mid || ''), upName: String(x.upName || ''), bvid: String(x.bvid || ''), title: String(x.title || ''), videoUrl: String(x.videoUrl || ''), webdavPath: String(x.webdavPath || '') }; });
}
async function saveDownloadSuccessD1(env, rec) {
  await initDownloadSuccessD1(env);
  await env.BILI_MONITOR_D1.prepare('INSERT INTO bili_monitor_downloads (t, mid, upName, bvid, title, videoUrl, webdavPath) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(Number(rec.t)||Date.now(), String(rec.mid||''), String(rec.upName||''), String(rec.bvid||''), String(rec.title||''), String(rec.videoUrl||''), String(rec.webdavPath||'')).run();
}
var d1UpFoldersReady = false;
async function initUpFolderIndexD1(env) {
  if (!env.BILI_MONITOR_D1) throw new Error('未绑定 BILI_MONITOR_D1');
  if (d1UpFoldersReady) return;
  await env.BILI_MONITOR_D1.exec("CREATE TABLE IF NOT EXISTS bili_monitor_up_folders (mid TEXT PRIMARY KEY, upName TEXT NOT NULL DEFAULT '', folder TEXT NOT NULL, updated_at TEXT DEFAULT (datetime('now')))");
  d1UpFoldersReady = true;
}
async function getUpFolderIndex(env, mid) {
  if (!env.BILI_MONITOR_D1 || !mid) return '';
  try {
    await initUpFolderIndexD1(env);
    var r = await env.BILI_MONITOR_D1.prepare('SELECT folder FROM bili_monitor_up_folders WHERE mid = ?').bind(String(mid)).first();
    return r && r.folder ? String(r.folder) : '';
  } catch (e) { return ''; }
}
async function setUpFolderIndex(env, mid, upName, folder) {
  if (!env.BILI_MONITOR_D1 || !mid || !folder) return;
  try {
    await initUpFolderIndexD1(env);
    await env.BILI_MONITOR_D1.prepare("INSERT INTO bili_monitor_up_folders (mid, upName, folder) VALUES (?, ?, ?) ON CONFLICT(mid) DO UPDATE SET upName = excluded.upName, folder = excluded.folder, updated_at = datetime('now')").bind(String(mid), String(upName || ''), String(folder)).run();
  } catch (e) {}
}
async function deleteUpFolderIndex(env, mid) {
  if (!env.BILI_MONITOR_D1 || !mid) return;
  try {
    await initUpFolderIndexD1(env);
    await env.BILI_MONITOR_D1.prepare('DELETE FROM bili_monitor_up_folders WHERE mid = ?').bind(String(mid)).run();
  } catch (e) {}
}
var kvLogBuffer=[];
var kvLogDirty=false;
async function addLog(env, level, msg) {
  // 写日志失败（KV/WebDAV 抖动）绝不允许影响主流程，否则会被误判成业务失败。
  try {
    if (env.BILI_MONITOR_D1) {
      try {
        await saveLogsToD1(env, [{ t: Date.now(), level: level, msg: String(msg) }]);
      } catch (e) {}
      return;
    }
    var settings = await getSettings(env);
    if (settings.logWebdavUrl) {
      try {
        var wdLogs = await getLogsFromWebdav(settings);
        wdLogs.unshift({ t: Date.now(), level: level, msg: String(msg) });
        if (wdLogs.length > 300) wdLogs.length = 300;
        await saveLogsToWebdav(settings, wdLogs);
      } catch (e) {}
      return;
    }
    kvLogBuffer.unshift({ t: Date.now(), level: level, msg: String(msg) });
    if (kvLogBuffer.length > 200) kvLogBuffer.length = 200;
    kvLogDirty = true;
  } catch (e) {}
}
async function flushKvLogs(env) {
  if (!kvLogDirty) return;
  kvLogDirty = false;
  await kvPut(env, 'logs', kvLogBuffer);
}

function parseMid(input) {
  const s = String(input || '').trim();
  if (/^\d+$/.test(s)) return s;
  const m = s.match(/(?:space\.bilibili\.com\/|uid[=:])(\d+)/);
  if (m) return m[1];
  const any = s.match(/(\d{5,})/);
  return any ? any[1] : '';
}

async function fetchUpName(mid, cookie, rsshubBase, env) {
  var cookie2 = await getFingerCookie(cookie);
  try {
    var resp = await fetch('https://api.bilibili.com/x/web-interface/card?mid=' + encodeURIComponent(String(mid)), { headers: biliHeaders(cookie2, 'https://space.bilibili.com/' + String(mid)) });
    var data = await resp.json();
    var name = data && data.data && data.data.card && data.data.card.name;
    if (name) return String(name).trim();
  } catch (e) {}
  var bases = getRsshubBases(rsshubBase);
  for (var i = 0; i < bases.length; i++) {
    try {
      var root = bases[i];
      var rssResp = await fetch(root + '/bilibili/user/video/' + encodeURIComponent(String(mid)), { headers: { 'User-Agent': UA, 'Accept': 'application/rss+xml, application/xml, text/xml, */*' } });
      if (!rssResp.ok) continue;
      var xml = await rssResp.text();
      var items = parseRssItems(xml);
      if (items.length && items[0].author) { var author = String(items[0].author).trim(); var cdata = author.match(/<!\[CDATA\[([\s\S]*?)\]\]>/); if (cdata) author = cdata[1].trim(); author = decodeXmlEntities(stripHtml(author)).replace(/\s+/g, ' ').trim(); if (author) return author; }
    } catch (e) {}
  }
  return String(mid);
}function sanitize(s) {
  if (!s) return 'untitled';
  const r = String(s).replace(/[\\\/:*?"<>|#%&{}\r\n\t]+/g, '_').trim();
  return r ? r.slice(0, 80) : 'untitled';
}

function stripHtml(s) {
  return String(s || '').replace(/<[^>]*>/g, '');
}

function truncate(s, n) {
  n = n || 300;
  const t = String(s || '').replace(/\s+/g, ' ').trim();
  return t.length > n ? t.slice(0, n) + '...' : t;
}

function base64Encode(str) {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const bytes = new TextEncoder().encode(str);
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const b1 = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const b2 = i + 2 < bytes.length ? bytes[i + 2] : 0;
    out += chars[b0 >> 2];
    out += chars[((b0 & 3) << 4) | (b1 >> 4)];
    out += i + 1 < bytes.length ? chars[((b1 & 15) << 2) | (b2 >> 6)] : '=';
    out += i + 2 < bytes.length ? chars[b2 & 63] : '=';
  }
  return out;
}

async function sendWeCom(webhook, kind, author, title, url, env, extraLines) {
  const lines = [
    '**' + (author || '未知') + ' 更新提醒：' + kind + '**',
    'UP主：' + (author || '未知'),
    '内容：' + truncate(title, 500),
    '链接：' + url
  ];
  if (Array.isArray(extraLines)) {
    for (var i = 0; i < extraLines.length; i++) {
      if (extraLines[i]) lines.push(String(extraLines[i]));
    }
  }
  const resp = await fetch(webhook, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ msgtype: 'markdown', markdown: { content: lines.join('\n') } })
  });
  const data = await resp.json().catch(function () { return null; });
  if (!resp.ok || (data && data.errcode !== undefined && data.errcode !== 0)) {
    throw new Error('企微返回 ' + resp.status + ' ' + JSON.stringify(data || ''));
  }
  await addLog(env, 'info', '已发送企微通知：' + kind + ' / ' + truncate(title, 60) + ' / ' + JSON.stringify(data || ''));
  return data;
}

// ===== 企微富通知：news 图文卡片 =====
// 企微群机器人没有 video 消息类型（只有 text/markdown/image/news/file/voice/template_card），
// 所以「发视频」的可行形态是图文卡片：群里显示大封面 + 标题 + 摘要，点开跳转视频页。
// 图片动态则额外用 image 消息把原图直接发出来（企微只收 base64 内联的 jpg/png，≤2MB）。
function biliImgUrl(u, suffix) {
  var s = String(u || '').trim();
  if (!s) return '';
  if (s.indexOf('//') === 0) s = 'https:' + s;
  else if (/^http:\/\//i.test(s)) s = 'https://' + s.slice(7);
  if (suffix) {
    // B站图片用 @ 后缀做尺寸/格式处理（如 @1192w.webp）：统一替换成 jpg 缩略，
    // 企微 image 消息只接受 jpg/png，webp 会被拒。
    var at = s.indexOf('@');
    s = (at < 0 ? s : s.slice(0, at)) + suffix;
  }
  return s;
}

function bytesToBase64(u8) {
  var chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  var out = '';
  var len = u8.length;
  for (var i = 0; i < len; i += 3) {
    var b0 = u8[i];
    var b1 = i + 1 < len ? u8[i + 1] : 0;
    var b2 = i + 2 < len ? u8[i + 2] : 0;
    out += chars[b0 >> 2];
    out += chars[((b0 & 3) << 4) | (b1 >> 4)];
    out += i + 1 < len ? chars[((b1 & 15) << 2) | (b2 >> 6)] : '=';
    out += i + 2 < len ? chars[b2 & 63] : '=';
  }
  return out;
}

async function sendWeComNews(webhook, card, env, label) {
  var article = {
    title: truncate(card.title || 'B站更新', 40),
    description: truncate(card.description || '', 150),
    url: card.url || 'https://www.bilibili.com/',
    picurl: biliImgUrl(card.picurl, '@640w.jpg')
  };
  if (!article.picurl) delete article.picurl; // 没有封面时不要传空串，否则企微可能判为无效参数
  var resp = await fetch(webhook, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ msgtype: 'news', news: { articles: [article] } })
  });
  var data = await resp.json().catch(function () { return null; });
  if (!resp.ok || (data && data.errcode !== undefined && data.errcode !== 0)) {
    throw new Error('企微返回 ' + resp.status + ' ' + JSON.stringify(data || ''));
  }
  await addLog(env, 'info', '已发送企微图文通知：' + (label || '') + ' / ' + truncate(article.title, 40) + ' / ' + JSON.stringify(data || ''));
  return data;
}

// 图片消息：下载 B站图（640 宽 jpg 缩略，体积小且格式合规）→ base64 + md5 → 发送。
// 单张失败只记日志不抛错：图片发不出去不该让整条通知失败。
async function sendWeComImage(webhook, imgUrl, env) {
  try {
    var u = biliImgUrl(imgUrl, '@640w.jpg');
    if (!u) return false;
    var resp = await fetch(u, { headers: { 'User-Agent': UA, 'Referer': 'https://www.bilibili.com/' } });
    if (!resp.ok) return false;
    var ctype = String(resp.headers.get('content-type') || '').toLowerCase();
    if (!/jpeg|jpg|png/.test(ctype)) return false;
    var buf = new Uint8Array(await resp.arrayBuffer());
    if (!buf.length || buf.length > 1900000) return false;
    var md5 = c189Md5Create();
    md5.update(buf);
    var r2 = await fetch(webhook, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ msgtype: 'image', image: { base64: bytesToBase64(buf), md5: md5.hex() } })
    });
    var d2 = await r2.json().catch(function () { return null; });
    if (!r2.ok || (d2 && d2.errcode !== undefined && d2.errcode !== 0)) return false;
    return true;
  } catch (e) {
    return false;
  }
}

// 统一富通知：先发一张图文卡片；若带 pics（图片动态），再补发原图，最多 4 张避免刷屏。
async function notifyRich(webhook, opts, env) {
  var kind = opts.kind || '更新';
  var author = opts.author || '未知';
  var title = String(opts.title || '').trim();
  var descParts = [];
  if (opts.text) descParts.push(String(opts.text));
  if (Array.isArray(opts.extraLines)) {
    for (var i = 0; i < opts.extraLines.length; i++) if (opts.extraLines[i]) descParts.push(String(opts.extraLines[i]));
  }
  var card = {
    title: author + ' 更新提醒：' + kind,
    description: (title || '（无标题）') + (descParts.length ? ' ｜ ' + descParts.join(' / ') : ''),
    url: opts.url || 'https://www.bilibili.com/',
    picurl: opts.pic || (opts.pics && opts.pics[0]) || ''
  };
  var data = await sendWeComNews(webhook, card, env, kind);
  var pics = Array.isArray(opts.pics) ? opts.pics.slice(0, 4) : [];
  for (var j = 0; j < pics.length; j++) {
    var okImg = await sendWeComImage(webhook, pics[j], env);
    if (!okImg) await addLog(env, 'warn', '企微图片消息发送失败（已跳过该图）：' + truncate(pics[j], 80));
  }
  return data;
}


var dlProgressKey = 'dlProgress';

async function writeDlProgress(env, p) {
  try {
    await statePut(env, dlProgressKey, p);
  } catch (e) {}
}

async function readDlProgress(env) {
  try {
    return await stateGet(env, dlProgressKey, null);
  } catch (e) {
    return null;
  }
}

// 查询远端文件大小：>=0 表示存在（-1 表示存在但拿不到大小），-2 表示确认不存在。
// 部分 WebDAV 服务端（如 AList/OneDrive 中转）在上传成功后仍可能返回 5xx 或直接断开连接，
// 因此不能只看 PUT 的状态码，必须回查远端文件来判定是否真的失败。
async function webdavRemoteSize(base, folder, filename, auth) {
  var url = base + '/' + folder + '/' + filename;
  var authHeaders = { 'Authorization': 'Basic ' + auth, 'User-Agent': UA };
  try {
    var r = await fetch(url, { method: 'PROPFIND', headers: Object.assign({ 'Depth': '0' }, authHeaders) });
    if (r.status === 207 || (r.status >= 200 && r.status < 300)) {
      var text = '';
      try { text = await r.text(); } catch (e) {}
      var m = text.match(/getcontentlength[^>]*>\s*(\d+)\s*</i);
      if (m) return Number(m[1]);
      return -1;
    }
  } catch (e1) {}
  try {
    var h = await fetch(url, { method: 'HEAD', headers: authHeaders });
    if (h.status >= 200 && h.status < 300) {
      var len = h.headers.get('content-length');
      return len === null || len === '' ? -1 : Number(len);
    }
  } catch (e2) {}
  try {
    var g = await fetch(url, { method: 'GET', headers: Object.assign({ 'Range': 'bytes=0-0' }, authHeaders) });
    if (g.status === 206 || (g.status >= 200 && g.status < 300)) {
      var cr = g.headers.get('content-range') || '';
      var cm = cr.match(/\/(\d+)/);
      if (cm) return Number(cm[1]);
      var cl = g.headers.get('content-length');
      return cl === null || cl === '' ? -1 : Number(cl);
    }
  } catch (e3) {}
  return -2;
}

function sleepMs(ms) {
  return new Promise(function (resolve) {
    try { setTimeout(resolve, ms); } catch (e) { resolve(); }
  });
}

// 统计实际发往 WebDAV 的字节数，并保留末尾若干字节用于内容抽查。
// 这是区分“确定中断（字节没发完）”与“疑似中断（字节发完了但响应阶段断开）”的关键依据。
function makeCountingUploadStream(source, state, tailLen, deadlineMs, heartbeatFn) {
  var tailKeep = tailLen || 1024;
  var tail = null;
  var ts = new TransformStream({
    transform: function (chunk, controller) {
      if (deadlineMs && Date.now() > deadlineMs) {
        state.deadlineHit = true;
        throw new Error('stream deadline exceeded');
      }
      if (heartbeatFn) { try { heartbeatFn(); } catch (eH) {} }
      var bytes = chunk && (chunk.byteLength || chunk.length) || 0;
      state.sent += bytes;
      if (tailKeep > 0 && bytes > 0) {
        var u8 = chunk instanceof Uint8Array ? chunk : new Uint8Array(chunk);
        if (!tail) {
          tail = u8.length > tailKeep ? u8.slice(u8.length - tailKeep) : u8.slice(0);
        } else {
          var merged = new Uint8Array(tail.length + u8.length);
          merged.set(tail, 0);
          merged.set(u8, tail.length);
          tail = merged.length > tailKeep ? merged.slice(merged.length - tailKeep) : merged;
        }
        state.tail = tail;
      }
      controller.enqueue(chunk);
    }
  });
  return source.pipeThrough(ts);
}

// 抽查远端文件末尾内容是否与本地一致：true 一致 / false 明确不一致 / null 无法验证（不作为失败依据）。
async function webdavTailMatches(base, folder, filename, auth, remoteSize, tail) {
  try {
    if (!tail || !tail.length || !(remoteSize > 0)) return null;
    var url = base + '/' + folder + '/' + filename;
    var start = Math.max(0, remoteSize - tail.length);
    var r = await fetch(url, { method: 'GET', headers: { 'Authorization': 'Basic ' + auth, 'User-Agent': UA, 'Range': 'bytes=' + start + '-' + (remoteSize - 1) } });
    if (r.status !== 206 && !(r.status >= 200 && r.status < 300)) return null;
    var buf = new Uint8Array(await r.arrayBuffer());
    if (buf.length === tail.length + start && r.status === 200) {
      // 服务器不支持 Range 返回了整个文件，取末尾比对
      buf = buf.subarray(buf.length - tail.length);
    } else if (buf.length !== tail.length) {
      return null;
    }
    for (var i = 0; i < tail.length; i++) {
      if (buf[i] !== tail[i]) return false;
    }
    return true;
  } catch (e) {
    return null;
  }
}

// 上传结果确认（仅用于连接中断等异常场景）：远端存在且大小与下载内容一致（或无法获取大小时按存在处理）才认为上传成功。
// OpenList 等服务文件列表有延迟，因此分多次、带间隔重试；大小一致时抽查末尾内容。
async function confirmWebdavUpload(base, folder, filename, auth, expectedSize, upState) {
  var delays = [0, 1500, 4000];
  for (var attempt = 0; attempt < delays.length; attempt++) {
    if (delays[attempt] > 0) await sleepMs(delays[attempt]);
    var remoteSize = await webdavRemoteSize(base, folder, filename, auth);
    if (remoteSize === -2) continue;
    if (remoteSize > 0 && expectedSize > 0 && Math.abs(remoteSize - expectedSize) > 1024) continue;
    var tailVerdict = await webdavTailMatches(base, folder, filename, auth, remoteSize, upState && upState.tail);
    if (tailVerdict === false) continue;
    return { ok: true, size: remoteSize };
  }
  return { ok: false };
}

// =====================================================================
// 天翼云盘直传（settings.uploadTarget = 'c189'）
// 移植自 bilibili-downloader 油猴脚本 c189 模块（流程参考 OpenList 天翼云盘 PC 驱动）：
//   用户粘贴浏览器 cloud.189.cn 登录 Cookie → unifyLoginForPC.action（SSO 自动跳转）
//   → getSessionForPC.action 换 sessionKey/sessionSecret → HMAC-SHA1 签名 API
//   → initMultiUpload → getMultiUploadUrls → 分片PUT(直传CDN) → commitMultiUploadFile
// 与油猴环境的差异：
//   - 无 CryptoJS：HMAC-SHA1 用 WebCrypto；AES-128-ECB 与 MD5 用下方纯 JS 实现（已过向量校验）
//   - 会话持久化到 D1/KV（stateGet/statePut），续签链 keepUserSession → accessToken → refreshToken
//     → 全失效时用设置里的 Cookie 自动重换，全部失败才提示重新复制 Cookie
// =====================================================================
const C189 = {
  APP_ID: '9317140619', CLIENT_TYPE: '10020', VERSION: '7.2.4.0',
  WEB_URL: 'https://cloud.189.cn', AUTH_URL: 'https://open.e.189.cn',
  API_URL: 'https://api.cloud.189.cn', UPLOAD_URL: 'https://upload.cloud.189.cn',
  RETURN_URL: 'https://m.cloud.189.cn/zhuanti/2020/loginErrorPc/index.html',
  CHANNEL_ID: 'web_cloud.189.cn',
};
var c189Mem = { token: null, tokenTs: 0, sessionTs: 0, dirCache: new Map(), inputMode: '', sessionPromise: null, accBlockUntil: 0, refreshBlockUntil: 0 };

function c189Suffix() {
  return { clientType: 'TELEPC', version: C189.VERSION, channelId: C189.CHANNEL_ID,
    rand: Math.floor(Math.random() * 1e5) + '_' + Math.floor(Math.random() * 1e10) };
}
function c189Qs(obj) {
  return Object.keys(obj).map(function (k) { return k + '=' + encodeURIComponent(obj[k]); }).join('&');
}
function c189Uuid() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
    var r = Math.random() * 16 | 0;
    return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16);
  });
}
function c189ParseJson(text) {
  try {
    // 天翼的文件/目录ID是17位长数字，超出JS安全整数精度，先转成字符串再解析
    return JSON.parse(String(text).replace(/("(?:id|fileId|folderId|parentId|uploadFileId)"\s*:\s*)(\d{16,})/g, '$1"$2"'));
  } catch (e) { return null; }
}
function c189AnonHeaders(extra) {
  return Object.assign({ 'User-Agent': UA, 'Accept': 'application/json;charset=UTF-8', 'Referer': C189.WEB_URL }, extra || {});
}

// ===== 增量 MD5（纯 JS，Uint8Array 输入；向量校验：MD5("abc")=90015098...f72，与 node crypto 对照通过）=====
function c189Md5Create() {
  var S = [7,12,17,22,7,12,17,22,7,12,17,22,7,12,17,22,
           5,9,14,20,5,9,14,20,5,9,14,20,5,9,14,20,
           4,11,16,23,4,11,16,23,4,11,16,23,4,11,16,23,
           6,10,15,21,6,10,15,21,6,10,15,21,6,10,15,21];
  var K = new Int32Array(64);
  for (var i = 0; i < 64; i++) K[i] = (Math.abs(Math.sin(i + 1)) * 4294967296) | 0;
  var h0 = 1732584193, h1 = -271733879, h2 = -1732584194, h3 = 271733878;
  var pending = new Uint8Array(64), pendingLen = 0, totalLen = 0;
  var api;
  function rotl(x, c) { return (x << c) | (x >>> (32 - c)); }
  function processBlock(block, off) {
    var M = new Int32Array(16);
    for (var i = 0; i < 16; i++) {
      M[i] = (block[off + i * 4]) | (block[off + i * 4 + 1] << 8) | (block[off + i * 4 + 2] << 16) | (block[off + i * 4 + 3] << 24);
    }
    var A = h0, B = h1, C = h2, D = h3;
    for (var j = 0; j < 64; j++) {
      var F, g;
      if (j < 16) { F = (B & C) | (~B & D); g = j; }
      else if (j < 32) { F = (D & B) | (~D & C); g = (5 * j + 1) % 16; }
      else if (j < 48) { F = B ^ C ^ D; g = (3 * j + 5) % 16; }
      else { F = C ^ (B | ~D); g = (7 * j) % 16; }
      F = (F + A + K[j] + M[g]) | 0;
      A = D; D = C; C = B;
      B = (B + rotl(F, S[j])) | 0;
    }
    h0 = (h0 + A) | 0; h1 = (h1 + B) | 0; h2 = (h2 + C) | 0; h3 = (h3 + D) | 0;
  }
  function update(u8) {
    totalLen += u8.length;
    var pos = 0;
    if (pendingLen > 0) {
      var take = Math.min(64 - pendingLen, u8.length - pos);
      pending.set(u8.subarray(pos, pos + take), pendingLen);
      pendingLen += take; pos += take;
      if (pendingLen === 64) { processBlock(pending, 0); pendingLen = 0; }
      else return api;
    }
    var nFull = Math.floor((u8.length - pos) / 64) * 64;
    for (var o = pos; o < pos + nFull; o += 64) processBlock(u8, o);
    pos += nFull;
    if (pos < u8.length) { pending.set(u8.subarray(pos)); pendingLen = u8.length - pos; }
    return api;
  }
  function finalizeRaw() {
    // 直接拼装最后一至两个块，不走 update（避免 pending 记账与 totalLen 二次累加）
    var lo = (totalLen * 8) % 4294967296;
    var hi = Math.floor((totalLen * 8) / 4294967296);
    var padLen = (pendingLen < 56) ? (56 - pendingLen) : (120 - pendingLen);
    var final = new Uint8Array(pendingLen + padLen + 8);
    final.set(pending.subarray(0, pendingLen), 0);
    final[pendingLen] = 0x80;
    for (var i = 0; i < 4; i++) {
      final[pendingLen + padLen + i] = (lo >>> (8 * i)) & 0xFF;
      final[pendingLen + padLen + 4 + i] = (hi >>> (8 * i)) & 0xFF;
    }
    for (var o = 0; o < final.length; o += 64) processBlock(final, o);
    var out = new Uint8Array(16);
    function w(v, o2) { for (var i2 = 0; i2 < 4; i2++) out[o2 + i2] = (v >>> (8 * i2)) & 0xFF; }
    w(h0, 0); w(h1, 4); w(h2, 8); w(h3, 12);
    return out;
  }
  api = {
    update: update,
    raw: finalizeRaw,
    hex: function () {
      var raw = finalizeRaw(); var s = '';
      for (var i = 0; i < raw.length; i++) s += (raw[i] < 16 ? '0' : '') + raw[i].toString(16);
      return s;
    }
  };
  return api;
}

// ===== AES-128-ECB 加密（纯 JS，PKCS7 填充，输出大写 HEX；向量校验通过）=====
// 用途：c189Api 的 params 加密（sessionSecret 前16位作 key）。Workers WebCrypto 不支持 ECB 模式。
var AES_SBOX = (function () {
  // 经典紧凑生成（参考 tiny-AES-c）：GF(2^8) 乘法逆元 + 仿射变换
  var sbox = new Uint8Array(256);
  var p = 1, q = 1;
  sbox[0] = 0x63;
  for (var i = 0; i < 255; i++) {
    p = p ^ ((p << 1) & 0xFF) ^ ((p & 0x80) ? 0x1B : 0);
    q ^= (q << 1) & 0xFF; q ^= (q << 2) & 0xFF; q ^= (q << 4) & 0xFF;
    if (q & 0x80) q ^= 0x09;
    q &= 0xFF;
    var xformed = q ^ ((q << 1) | (q >>> 7)) ^ ((q << 2) | (q >>> 6)) ^ ((q << 3) | (q >>> 5)) ^ ((q << 4) | (q >>> 4));
    sbox[p] = (xformed ^ 0x63) & 0xFF;
  }
  return sbox;
})();
function aesXtime(x) { return ((x << 1) ^ ((x & 0x80) ? 0x1B : 0)) & 0xFF; }
function aesEncryptBlock(input, rk, out) {
  var s = new Uint8Array(16);
  for (var i = 0; i < 16; i++) s[i] = input[i] ^ rk[i];
  for (var round = 1; round <= 10; round++) {
    for (i = 0; i < 16; i++) s[i] = AES_SBOX[s[i]];
    var t;
    t = s[1]; s[1] = s[5]; s[5] = s[9]; s[9] = s[13]; s[13] = t;
    t = s[2]; s[2] = s[10]; s[10] = t; t = s[6]; s[6] = s[14]; s[14] = t;
    t = s[15]; s[15] = s[11]; s[11] = s[7]; s[7] = s[3]; s[3] = t;
    if (round !== 10) {
      for (var c = 0; c < 16; c += 4) {
        var a0 = s[c], a1 = s[c + 1], a2 = s[c + 2], a3 = s[c + 3];
        var h = a0 ^ a1 ^ a2 ^ a3;
        s[c] ^= h ^ aesXtime(a0 ^ a1);
        s[c + 1] ^= h ^ aesXtime(a1 ^ a2);
        s[c + 2] ^= h ^ aesXtime(a2 ^ a3);
        s[c + 3] ^= h ^ aesXtime(a3 ^ a0);
      }
    }
    for (i = 0; i < 16; i++) s[i] ^= rk[round * 16 + i];
  }
  out.set(s);
}
function c189AesEcbHex(dataStr, key16) {
  var keyBytes = new TextEncoder().encode(String(key16 || ''));
  var dataBytes = new TextEncoder().encode(String(dataStr || ''));
  // 密钥扩展
  var rk = new Uint8Array(176);
  rk.set(keyBytes.subarray(0, 16));
  var rcon = 1;
  for (var i = 16; i < 176; i += 4) {
    var t0 = rk[i - 4], t1 = rk[i - 3], t2 = rk[i - 2], t3 = rk[i - 1];
    if (i % 16 === 0) {
      var tmp = t0;
      t0 = AES_SBOX[t1] ^ rcon; t1 = AES_SBOX[t2]; t2 = AES_SBOX[t3]; t3 = AES_SBOX[tmp];
      rcon = ((rcon << 1) ^ ((rcon & 0x80) ? 0x1B : 0)) & 0xFF;
    }
    rk[i] = rk[i - 16] ^ t0; rk[i + 1] = rk[i - 15] ^ t1; rk[i + 2] = rk[i - 14] ^ t2; rk[i + 3] = rk[i - 13] ^ t3;
  }
  // PKCS7 填充
  var padLen = 16 - (dataBytes.length % 16);
  var padded = new Uint8Array(dataBytes.length + padLen);
  padded.set(dataBytes);
  for (i = dataBytes.length; i < padded.length; i++) padded[i] = padLen;
  var outHex = '';
  var block = new Uint8Array(16);
  for (i = 0; i < padded.length; i += 16) {
    aesEncryptBlock(padded.subarray(i, i + 16), rk, block);
    for (var j = 0; j < 16; j++) outHex += (block[j] < 16 ? '0' : '') + block[j].toString(16);
  }
  return outHex.toUpperCase();
}

// ===== 会话管理 =====
async function c189GetToken(env) {
  if (c189Mem.token && Date.now() - c189Mem.tokenTs < 120000) return c189Mem.token;
  const stored = await stateGet(env, 'c189Token', null);
  c189Mem.token = stored && stored.SessionKey ? stored : null;
  c189Mem.tokenTs = Date.now();
  return c189Mem.token;
}
async function c189SaveToken(env, t) {
  c189Mem.token = t; c189Mem.tokenTs = Date.now();
  // 换了新凭据就清掉备用链的冷却，避免新 token 被旧冷却挡住
  c189Mem.accBlockUntil = 0; c189Mem.refreshBlockUntil = 0;
  await statePut(env, 'c189Token', t);
}
// 从跳转地址换取会话
async function c189GetSessionFromRedirect(env, redirectUrl) {
  const qs = c189Qs(Object.assign(c189Suffix(), { returnType: 'JSON', redirectURL: redirectUrl }));
  const resp = await fetch(C189.API_URL + '/getSessionForPC.action?' + qs, {
    method: 'POST', headers: c189AnonHeaders({ 'X-Request-ID': c189Uuid() }),
  });
  const j = c189ParseJson(await resp.text());
  if (!j || !j.sessionKey || (j.res_code !== undefined && j.res_code != 0)) {
    throw new Error('天翼换取会话失败: ' + ((j && j.res_message) || ('HTTP ' + resp.status)));
  }
  const tok = {
    SessionKey: j.sessionKey, SessionSecret: j.sessionSecret,
    FamilySessionKey: j.familySessionKey || '', FamilySessionSecret: j.familySessionSecret || '',
    AccessToken: j.accessToken || '', RefreshToken: j.refreshToken || '',
    LoginName: j.loginName || '',
  };
  await c189SaveToken(env, tok);
  c189Mem.sessionTs = Date.now();
  return tok;
}
// 用设置里粘贴的内容获取上传会话。三种输入自动识别：
//   ⓪ 油猴脚本存储的 bdp_c189_token 整段 JSON（推荐：SessionKey/SessionSecret 直接可用，无需登录流程）
//   ① 浏览器登录跳转的最终网址（票据直换）
//   ② cloud.189.cn 的整串 Cookie（Worker 端复现 SSO 跳转，可能因缺少 open.e.189.cn 域 Cookie 失败）
async function c189LoginFromCookie(env, settings) {
  let raw = String(settings.c189Cookie || '').trim();
  if (!raw) {
    const err = new Error('未配置天翼云盘登录信息：推荐在油猴「B站视频解析下载Pro」的数据存储里复制 bdp_c189_token 的值粘贴进来（Tampermonkey 图标 → 该脚本 → 编辑 → 存储 标签页）');
    err.noRetry = true;
    throw err;
  }
  // 兼容复制时带上的外层引号（Tampermonkey 存储界面显示的值带引号）
  if (raw.charAt(0) === '"') {
    try { const unq = JSON.parse(raw); if (typeof unq === 'string') raw = unq.trim(); } catch (eQ) {}
  }
  // ⓪ 会话 JSON 直用：跳过一切登录流程
  if (raw.charAt(0) === '{') {
    let tok = null;
    try { tok = JSON.parse(raw); } catch (eTok) {}
    if (!tok || !tok.SessionKey || !tok.SessionSecret) {
      const err = new Error('粘贴的 JSON 不是有效的天翼会话数据（缺少 SessionKey/SessionSecret）——请完整复制油猴脚本数据存储里 bdp_c189_token 的值');
      err.noRetry = true;
      throw err;
    }
    tok.FamilySessionKey = tok.FamilySessionKey || ''; tok.FamilySessionSecret = tok.FamilySessionSecret || '';
    tok.AccessToken = tok.AccessToken || ''; tok.RefreshToken = tok.RefreshToken || '';
    tok.LoginName = tok.LoginName || '';
    c189Mem.inputMode = 'json';
    await c189SaveToken(env, tok);
    // 立即校验：keepUserSession 失败会自动走 accessToken→refreshToken 续签；
    // JSON 模式下续签链走到尽头不再回退登录（见 c189EnsureSession 的 inputMode 守卫）
    c189Mem.sessionTs = 0;
    await c189EnsureSession(env, settings);
    return c189Mem.token;
  }
  c189Mem.inputMode = /^https?:\/\//i.test(raw) ? 'ticket' : 'cookie';
  // ① 票据直换：输入本身就是一个登录跳转网址
  if (c189Mem.inputMode === 'ticket') {
    try {
      return await c189GetSessionFromRedirect(env, raw);
    } catch (e) {
      const err = new Error('票据换取会话失败（' + String(e && e.message || e) + '）——票据可能已被使用过，请重新获取最新跳转网址，或改粘贴油猴脚本的 bdp_c189_token');
      err.noRetry = true;
      throw err;
    }
  }
  // ② Cookie 模式：Worker 端复现 SSO 跳转
  const cookie = raw;
  const qs = 'appId=' + C189.APP_ID + '&clientType=' + C189.CLIENT_TYPE + '&returnURL=' + encodeURIComponent(C189.RETURN_URL) + '&timeStamp=' + Date.now();
  const resp = await fetch(C189.WEB_URL + '/api/portal/unifyLoginForPC.action?' + qs, {
    headers: { 'User-Agent': UA, 'Cookie': cookie, 'Referer': C189.WEB_URL + '/', 'Accept': 'application/json, text/html' },
    redirect: 'follow',
  });
  const finalUrl = resp.url || '';
  // 未登录时会被带到带 lt/reqId 参数的登录页
  if (resp.status >= 400 || /[?&]lt=/.test(finalUrl) || /[?&]reqId=/.test(finalUrl)) {
    let landed = '';
    try { const u = new URL(finalUrl); landed = u.host + u.pathname + (u.search || '').slice(0, 120); } catch (eU) { landed = finalUrl.slice(0, 150); }
    const err = new Error('天翼 Cookie 换会话失败：SSO 未自动跳转（落在 ' + (landed || '未知') + '）。多半是复制的 Cookie 缺少 open.e.189.cn 域的登录态——推荐改用「打开登录页」方式：浏览器登录后把地址栏最终网址粘贴进来');
    err.noRetry = true;
    throw err;
  }
  await c189GetSessionFromRedirect(env, finalUrl);
  return c189Mem.token;
}
// 设置里的登录信息是哪种形态：json（粘贴 bdp_c189_token）/ ticket（跳转网址）/ cookie / none
function c189CookieMode(settings) {
  const raw = String((settings && settings.c189Cookie) || '').trim();
  if (!raw) return 'none';
  if (raw.charAt(0) === '{' || raw.charAt(0) === '"') return 'json';
  return /^https?:\/\//i.test(raw) ? 'ticket' : 'cookie';
}
// 5xx/网络抖动属于「接口暂时不可用」，不能据此判定会话失效
function c189IsTransient(msg) {
  const s = String(msg || '');
  if (/接口错误\(5\d\d\)/.test(s)) return true;
  return /error code: ?5\d\d|fetch failed|网络错误|timed? ?out|ECONN|UND_ERR|socket hung up|连接超时|522|503|504/i.test(s);
}
// 用 accessToken 换新会话（成功即写盘）。返回 { token } 或 { error, soft }（soft=接口抖动，非会话失效）
async function c189SessionFromAccessToken(env, t) {
  try {
    const qs = c189Qs(Object.assign(c189Suffix(), { returnType: 'JSON', appId: C189.APP_ID, accessToken: t.AccessToken }));
    const resp = await fetch(C189.API_URL + '/getSessionForPC.action?' + qs, { headers: c189AnonHeaders({ 'X-Request-ID': c189Uuid() }) });
    const txt = await resp.text();
    const j = c189ParseJson(txt);
    // 成功响应可能不带 res_code，只要拿到 sessionKey/sessionSecret 即算成功
    if (j && j.sessionKey && j.sessionSecret && (j.res_code == null || j.res_code == 0)) {
      t.SessionKey = j.sessionKey; t.SessionSecret = j.sessionSecret;
      if (j.accessToken) t.AccessToken = j.accessToken;
      if (j.refreshToken) t.RefreshToken = j.refreshToken;
      await c189SaveToken(env, t);
      c189Mem.sessionTs = Date.now();
      return { token: t };
    }
    return { error: 'HTTP ' + resp.status + ' ' + String(txt).slice(0, 150), soft: resp.status >= 500 || c189IsTransient(txt) };
  } catch (e) {
    const m = String(e && e.message || e);
    return { error: m.slice(0, 150), soft: c189IsTransient(m) };
  }
}
// 会话保活与刷新（带 120s TTL：一次上传流程中目录探测与上传各调一次，避免重复保活请求）
// 同一 isolate 内并发调用合并成一次，避免两个请求同时换 SessionKey 互相踩掉
async function c189EnsureSession(env, settings) {
  const t = await c189GetToken(env);
  if (!t) return await c189LoginFromCookie(env, settings);
  if (!c189Mem.inputMode) c189Mem.inputMode = c189CookieMode(settings);
  if (Date.now() - c189Mem.sessionTs < 120000) return c189Mem.token;
  if (!c189Mem.sessionPromise) c189Mem.sessionPromise = c189EnsureSessionInner(env, settings, t);
  const p = c189Mem.sessionPromise;
  try { return await p; }
  finally { if (c189Mem.sessionPromise === p) c189Mem.sessionPromise = null; }
}
async function c189EnsureSessionInner(env, settings, t) {
  const notes = [];
  // 判定原则：keepUserSession 是唯一能证明「会话有效/失效」的调用。
  // 它的业务层拒绝（res_message/res_code）才算真失效；5xx/网络抖动一律按可重试处理，
  // 不能因为备用链（accessToken/refreshToken 常已过期或限流）也失败就去误报会话失效。
  let keepMsg = '';
  let keepDefinite = false;
  let keepTransient = false;

  // 0) keepUserSession 保活（天翼边缘偶发 522/5xx：退避重试 3 次）
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      await c189ApiSigned(env, settings, 'GET', C189.API_URL + '/keepUserSession.action');
      c189Mem.sessionTs = Date.now();
      return c189Mem.token;
    } catch (e0) {
      keepMsg = String(e0 && e0.message || e0);
      keepTransient = c189IsTransient(keepMsg);
      keepDefinite = !keepTransient;
      if (!keepTransient || attempt === 3) break;
      await sleepMs(1500 * attempt);
    }
  }
  notes.push('keepUserSession=' + keepMsg.slice(0, 150));

  // 1) accessToken 换新会话（AccessToken 有效期短，失败属常态；带 30 分钟冷却避免重复 400）
  if (t.AccessToken && Date.now() >= (c189Mem.accBlockUntil || 0)) {
    const r1 = await c189SessionFromAccessToken(env, t);
    if (r1.token) return r1.token;
    // UserInvalidOpenToken 说明这个 accessToken 已永久无效，短期内不必再试
    if (/UserInvalidOpenToken|accessToken.*invalid/i.test(r1.error)) c189Mem.accBlockUntil = Date.now() + 30 * 60000;
    notes.push('accessToken=' + r1.error);
  } else {
    notes.push('accessToken=' + (t.AccessToken ? '冷却中' : '无'));
  }

  // 2) refreshToken 刷新（429 说明被限流，冷却 10 分钟；成功后立刻用新 accessToken 换会话）
  if (t.RefreshToken && Date.now() >= (c189Mem.refreshBlockUntil || 0)) {
    try {
      const resp2 = await fetch(C189.AUTH_URL + '/api/oauth2/refreshToken.do', {
        method: 'POST',
        headers: c189AnonHeaders({ 'Content-Type': 'application/x-www-form-urlencoded' }),
        body: c189Qs({ clientId: C189.APP_ID, refreshToken: t.RefreshToken, grantType: 'refresh_token', format: 'json' }),
      });
      const txt2 = await resp2.text();
      const j2 = c189ParseJson(txt2);
      if (resp2.status === 429) c189Mem.refreshBlockUntil = Date.now() + 10 * 60000;
      if (j2 && j2.accessToken) {
        t.AccessToken = j2.accessToken;
        if (j2.refreshToken) t.RefreshToken = j2.refreshToken;
        c189Mem.accBlockUntil = 0;
        await c189SaveToken(env, t);
        const r2 = await c189SessionFromAccessToken(env, t);
        if (r2.token) return r2.token;
        notes.push('refreshToken=换到 accessToken 但换会话失败: ' + r2.error);
      } else {
        notes.push('refreshToken=HTTP ' + resp2.status + ' ' + String(txt2).slice(0, 150));
      }
    } catch (e2) {
      notes.push('refreshToken=' + String(e2 && e2.message || e2).slice(0, 150));
    }
  } else {
    notes.push('refreshToken=' + (t.RefreshToken ? '冷却中' : '无'));
  }

  const detail = '（' + notes.join('；') + '）';
  // 3a) 保活只是遇到 5xx/网络抖动 → 可重试错误（备用链失败属预期，不作为失效依据）
  if (!keepDefinite) {
    const errSoft = new Error('天翼接口暂时不可用（keepUserSession 遇到 ' + (keepTransient ? '5xx/网络超时' : '异常') + '）' + detail + '——稍后会自动重试');
    errSoft.stage = 'upload';
    throw errSoft;
  }
  // 3b) 保活被业务层拒绝：JSON 会话模式没有登录流程可回退，直接报错
  if (c189Mem.inputMode === 'json') {
    const err = new Error('天翼会话已失效' + detail + '——请在油猴脚本里重新扫码登录后，复制新的 bdp_c189_token 粘贴进来');
    err.noRetry = true;
    throw err;
  }
  return await c189LoginFromCookie(env, settings);
}

// ===== 签名 API 请求（HMAC-SHA1 签名 + AES-ECB 加密 params）=====
async function c189HmacSha1Hex(data, secret) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(data));
  const u8 = new Uint8Array(sig);
  let s = '';
  for (let i = 0; i < u8.length; i++) s += (u8[i] < 16 ? '0' : '') + u8[i].toString(16);
  return s.toUpperCase();
}
async function c189ApiSigned(env, settings, method, url, params, extraQuery) {
  const t = await c189GetToken(env);
  if (!t || !t.SessionKey) throw new Error('天翼云盘未登录');
  const qsArr = [];
  const suffix = c189Suffix();
  Object.keys(suffix).forEach(function (k) { qsArr.push(k + '=' + encodeURIComponent(suffix[k])); });
  let paramsData = '';
  if (params) {
    const raw = Object.keys(params).sort().map(function (k) { return k + '=' + params[k]; }).join('&');
    paramsData = c189AesEcbHex(raw, String(t.SessionSecret).slice(0, 16));
    qsArr.push('params=' + encodeURIComponent(paramsData));
  }
  if (extraQuery) Object.keys(extraQuery).forEach(function (k) { qsArr.push(k + '=' + encodeURIComponent(extraQuery[k])); });
  const date = new Date().toUTCString();
  const urlpath = url.replace(/^https?:\/\/[^\/]+/i, '').replace(/\?.*$/, '');
  const data = 'SessionKey=' + t.SessionKey + '&Operate=' + method + '&RequestURI=' + urlpath + '&Date=' + date + (paramsData ? '&params=' + paramsData : '');
  const sig = await c189HmacSha1Hex(data, String(t.SessionSecret));
  const resp = await fetch(url + '?' + qsArr.join('&'), {
    method: method,
    headers: c189AnonHeaders({ Date: date, SessionKey: t.SessionKey, 'X-Request-ID': c189Uuid(), Signature: sig }),
  });
  const text = await resp.text();
  if (resp.status >= 400) throw new Error('天翼接口错误(' + resp.status + '): ' + text.slice(0, 200));
  const j = c189ParseJson(text);
  // res_code 可能为 null（成功），只有明确非0才算失败
  if (j && j.res_code != null && j.res_code != 0) throw new Error('天翼接口错误: ' + (j.res_message || JSON.stringify(j).slice(0, 200)));
  return j;
}
async function c189Api(env, settings, method, url, params, extraQuery) {
  // 天翼服务端/边缘偶发 522/5xx（CF error page）与网络抖动：签名 GET 调用均为幂等操作，
  // 对可重试错误自动重试 3 次（间隔递增），避免一次抖动导致整个上传失败。
  let lastErr = null;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      await c189EnsureSession(env, settings);
      return await c189ApiSigned(env, settings, method, url, params, extraQuery);
    } catch (e) {
      lastErr = e;
      const msg = String(e && e.message || e);
      const retryable = /接口错误\(5\d\d\)|error code: 5\d\d|fetch failed|网络错误|timed? ?out|ECONN|UND_ERR|socket|暂时不可用/i.test(msg);
      if (attempt === 3 || !retryable) throw e;
      await sleepMs(2000 * attempt);
    }
  }
  throw lastErr;
}

// ===== 目录与文件 =====
async function c189ListDir(env, settings, folderId) {
  const resp = await c189Api(env, settings, 'GET', C189.API_URL + '/listFiles.action', null, {
    folderId: String(folderId), fileType: '0', mediaAttr: '0', iconOption: '5', pageNum: '1', pageSize: '1000',
    recursive: '0', orderBy: 'filename', descending: 'false',
  });
  const ao = (resp && resp.fileListAO) || {};
  return { folders: ao.folderList || [], files: ao.fileList || [] };
}
async function c189FindSubFolder(env, settings, parentId, name) {
  const key = parentId + '/' + name;
  if (c189Mem.dirCache.has(key)) return c189Mem.dirCache.get(key);
  const r = await c189ListDir(env, settings, parentId);
  let hit = null;
  r.folders.forEach(function (f) { if (f.name === name) hit = f; });
  const res = hit ? { exists: true, id: hit.id } : { exists: false, id: '' };
  c189Mem.dirCache.set(key, res);
  return res;
}
// 天翼接口对 emoji/非BMP字符会报 EmojiArgumentError：先按字典替换，再丢弃残余特殊符号
const C189_EMOJI_WORDS = {
  '🍎': '[apple]', '🍏': '[green-apple]', '🍊': '[orange]', '🍋': '[lemon]', '🍌': '[banana]',
  '🍉': '[watermelon]', '🍇': '[grapes]', '🍓': '[strawberry]', '🍒': '[cherry]', '🍑': '[peach]',
  '🍍': '[pineapple]', '🥝': '[kiwi]', '🥥': '[coconut]', '🥭': '[mango]', '🍐': '[pear]',
  '🍅': '[tomato]', '🍆': '[eggplant]', '🌽': '[corn]', '🥕': '[carrot]', '🥔': '[potato]',
  '🌰': '[chestnut]', '🍄': '[mushroom]', '🍞': '[bread]', '🍖': '[meat]', '🍗': '[chicken]',
  '🍔': '[burger]', '🍟': '[fries]', '🍕': '[pizza]', '🍰': '[cake]', '🎂': '[birthday-cake]',
  '🍭': '[lollipop]', '🍬': '[candy]', '🍫': '[chocolate]', '🍿': '[popcorn]', '🍩': '[donut]',
  '🍪': '[cookie]', '🥛': '[milk]', '☕': '[coffee]', '🍵': '[tea]', '🍺': '[beer]', '🍻': '[beers]',
  '🍷': '[wine]', '🥂': '[cheers]', '🍶': '[sake]', '🥃': '[whisky]', '🍸': '[cocktail]',
  '❤': '[heart]', '♥': '[heart]', '💔': '[broken-heart]', '💕': '[two-hearts]', '💖': '[heart-sparkle]',
  '💗': '[heart-grow]', '💓': '[heartbeat]', '💞': '[revolving-hearts]', '💘': '[heart-arrow]',
  '💝': '[heart-gift]', '💟': '[heart-deco]', '❣': '[heart-excl]', '💜': '[purple-heart]',
  '💙': '[blue-heart]', '💚': '[green-heart]', '💛': '[yellow-heart]', '🧡': '[orange-heart]',
  '🤍': '[white-heart]', '🖤': '[black-heart]', '🤎': '[brown-heart]', '💯': '[100]',
  '🔥': '[fire]', '✨': '[sparkles]', '⭐': '[star]', '🌟': '[glowing-star]', '💫': '[dizzy]',
  '⚡': '[zap]', '☀': '[sun]', '🌙': '[moon]', '🌈': '[rainbow]', '☁': '[cloud]', '❄': '[snowflake]',
  '🌸': '[cherry-blossom]', '🌺': '[hibiscus]', '🌹': '[rose]', '🌻': '[sunflower]', '🌷': '[tulip]',
  '🌼': '[blossom]', '🍀': '[four-leaf-clover]', '🌿': '[herb]', '🌱': '[seedling]', '🌳': '[tree]',
  '🎉': '[tada]', '🎊': '[confetti]', '🎁': '[gift]', '🎈': '[balloon]', '🎀': '[ribbon]',
  '👍': '[thumbsup]', '👎': '[thumbsdown]', '👏': '[clap]', '🙏': '[pray]', '💪': '[muscle]',
  '👌': '[ok]', '✌': '[victory]', '🤝': '[handshake]', '🤔': '[thinking]', '😊': '[smile]',
  '😄': '[grin]', '😁': '[beaming]', '😂': '[joy]', '😭': '[sob]', '😍': '[heart-eyes]',
  '😘': '[kiss]', '😎': '[cool]', '🥰': '[smiling-hearts]', '😳': '[flushed]', '😱': '[scream]',
  '🎵': '[musical-note]', '🎶': '[notes]', '🎤': '[mic]', '🎧': '[headphone]', '🎬': '[clapper]',
  '📌': '[pushpin]', '📎': '[paperclip]', '✅': '[check]', '❌': '[cross]', '⚠': '[warning]',
  '🚀': '[rocket]', '🏆': '[trophy]', '🥇': '[1st]', '👑': '[crown]', '💡': '[bulb]', '📢': '[loudspeaker]',
};
function c189EmojiToText(name) {
  let out = String(name || '');
  Object.keys(C189_EMOJI_WORDS).forEach(function (k) {
    if (out.indexOf(k) !== -1) out = out.split(k).join(C189_EMOJI_WORDS[k]);
  });
  out = out
    .replace(/[\u{1F000}-\u{1FAFF}]/gu, '')
    .replace(/[\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE00}-\u{FE0F}\u{200D}\u{20E3}]/gu, '')
    .replace(/[\u{E0020}-\u{E007F}]/gu, '');
  out = out.replace(/[\[【(（]\s*[\]】)）]/g, '')
    .replace(/([\[【(（][A-Za-z0-9-]+[\]】)）])\1+/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .replace(/\s+([._\-)\]】])/g, '$1')
    .trim();
  return out;
}
function c189SafeFileName(name) {
  let out = c189EmojiToText(name);
  out = out.replace(/[\\/:*?"<>|\r\n\t]/g, '_').replace(/^\.+/, '').replace(/[. ]+$/, '');
  if (!out) out = '未命名';
  const dot = out.lastIndexOf('.');
  const ext = dot > 0 && out.length - dot <= 10 ? out.slice(dot) : '';
  const body = ext ? out.slice(0, dot) : out;
  const maxBody = 200 - ext.length;
  if (body.length > maxBody) out = body.slice(0, maxBody) + ext;
  return { name: out, changed: out !== String(name || '') };
}

// ===== 分片上传（initMultiUpload → 分片PUT → commitMultiUploadFile，与油猴版同款）=====
async function c189UploadBlob(env, settings, rawFileName, u8, dirId, onProgress, heartbeatFn) {
  const fixed = c189SafeFileName(rawFileName);
  const fileName = fixed.name;
  await c189EnsureSession(env, settings);
  const SLICE = 10 * 1024 * 1024;
  const count = Math.max(1, Math.ceil(u8.length / SLICE));
  // 开始日志：失败时可从日志面板直接比对 fileMd5 与网盘实际文件，判断是否为传输截断
  await addLog(env, 'info', '[天翼上传] ' + fileName + '：' + (u8.length / 1024 / 1024).toFixed(2) + 'MB，' + count + ' 分片，目录 ' + dirId);
  const fileMd5 = c189Md5Create();
  const sliceHexs = []; const partInfos = [];
  for (let i = 0; i < count; i++) {
    const seg = u8.subarray(i * SLICE, Math.min((i + 1) * SLICE, u8.length));
    const sm = c189Md5Create();
    sm.update(seg);
    // 关键：只 finalize 一次！hex 与 base64 必须派生自同一份原始摘要。
    // 此前 hex() 后再 raw() 会在已 padding 的状态上二次 finalize，导致 partInfo 摘要错误
    // → 服务器回填的 Content-MD5 与真实 body 不符 → 稳定 BadDigest。
    const sraw = sm.raw();
    sliceHexs.push(c189RawToHex(sraw));
    partInfos.push((i + 1) + '-' + c189RawToBase64(sraw));
    fileMd5.update(seg);
  }
  const fileMd5Hex = fileMd5.hex().toUpperCase();
  const sliceMd5Hex = count === 1 ? fileMd5Hex : c189Md5Create().update(new TextEncoder().encode(sliceHexs.join('\n'))).hex().toUpperCase();
  const init = await c189Api(env, settings, 'GET', C189.UPLOAD_URL + '/person/initMultiUpload', {
    parentFolderId: String(dirId), fileName: encodeURIComponent(fileName),
    fileSize: String(u8.length), sliceSize: String(SLICE), lazyCheck: '1',
  });
  const uploadFileId = init && init.data && init.data.uploadFileId;
  if (!uploadFileId) throw new Error('initMultiUpload失败: ' + JSON.stringify(init).slice(0, 200));
  const isInstant = init.data.fileDataExists == 1; // 秒传
  if (!isInstant) {
    for (let s = 0; s < count; s++) {
      const ur = await c189Api(env, settings, 'GET', C189.UPLOAD_URL + '/person/getMultiUploadUrls', {
        uploadFileId: uploadFileId, partInfo: partInfos[s],
      });
      const urlsMap = (ur && ur.uploadUrls) || (ur && ur.data && ur.data.uploadUrls);
      const info = urlsMap && urlsMap['partNumber_' + (s + 1)];
      if (!info || !info.requestURL) throw new Error('获取分片' + (s + 1) + '上传地址失败: ' + JSON.stringify(ur).slice(0, 200));
      const putHeaders = {};
      String(info.requestHeader || '').split('&').forEach(function (kv) {
        const idx = kv.indexOf('=');
        if (idx > 0) putHeaders[kv.slice(0, idx)] = kv.slice(idx + 1);
      });
      // OSS 地址可能是 http，强制升级 https
      const putBase = info.requestURL.replace(/^http:\/\//i, 'https://');
      const putUrl = putBase + (putBase.indexOf('?') === -1 ? '?' : '&') + c189Qs(c189Suffix());
      const seg = u8.subarray(s * SLICE, Math.min((s + 1) * SLICE, u8.length));
      // 与油猴 GM_xhr 完全同款：默认带 Accept + Referer: cloud.189.cn（部分 CDN 对裸 PUT 返回 400）
      const gmPutHeaders = Object.assign({ 'Accept': 'application/json;charset=UTF-8', 'Referer': C189.WEB_URL }, putHeaders);
      // 变体依次尝试：GM_xhr 同款头+suffix → 仅 requestHeader → 不带 suffix（URL 签名严格时）
      const putVariants = [
        { url: putUrl, headers: gmPutHeaders },
        { url: putUrl, headers: putHeaders },
        { url: putBase, headers: gmPutHeaders },
      ];
      let ok = false; let lastErr = '';
      for (let vi = 0; vi < putVariants.length && !ok; vi++) {
        // 变体0（油猴同款）最多试3次；4xx 原则上换变体，但 BadDigest（大 body 传输截断）
        // 属瞬时网络问题，同变体重试有意义
        for (let retry = 0; retry < (vi === 0 ? 3 : 1) && !ok; retry++) {
          if (heartbeatFn) { try { await heartbeatFn(); } catch (eHb) {} }
          try {
            const pr = await fetch(putVariants[vi].url, { method: 'PUT', headers: putVariants[vi].headers, body: seg });
            if (pr.status === 200 || pr.status === 201) { ok = true; break; }
            let respSnippet = '';
            try { respSnippet = String(await pr.text()).slice(0, 200); } catch (eT) {}
            lastErr = 'HTTP ' + pr.status + (respSnippet ? ' resp=' + respSnippet : '') + ' (变体' + (vi + 1) + ')';
            if (pr.status >= 400 && pr.status < 500) {
              if (respSnippet.indexOf('BadDigest') !== -1 && retry < (vi === 0 ? 2 : 0)) { await sleepMs(2000 * (retry + 1)); continue; }
              break; // 其他4xx：请求形态问题，换下一变体
            }
            await sleepMs(1000 * (retry + 1));
          } catch (e) {
            lastErr = '变体' + (vi + 1) + ': ' + String(e && e.message || e);
            await sleepMs(1000);
          }
        }
      }
      if (!ok) throw new Error('分片' + (s + 1) + '/' + count + '上传失败: ' + lastErr);
      if (onProgress) onProgress(Math.min((s + 1) * SLICE, u8.length), u8.length);
    }
  }
  const cm = await c189Api(env, settings, 'GET', C189.UPLOAD_URL + '/person/commitMultiUploadFile', {
    uploadFileId: uploadFileId, fileMd5: fileMd5Hex, sliceMd5: sliceMd5Hex,
    lazyCheck: '1', isLog: '0', opertype: '3',
  });
  if (cm && cm.res_code != null && cm.res_code != 0 && cm.res_code !== '0') {
    throw new Error('提交上传失败: ' + (cm.res_message || cm.res_code));
  }
  return { fileName: fileName, instant: isInstant };
}
function c189RawToBase64(raw) {
  let bin = '';
  for (let i = 0; i < raw.length; i++) bin += String.fromCharCode(raw[i]);
  return btoa(bin);
}
function c189RawToHex(raw) {
  let s = '';
  for (let i = 0; i < raw.length; i++) s += (raw[i] < 16 ? '0' : '') + raw[i].toString(16);
  return s.toUpperCase();
}

// ===== 天翼云盘下载+上传主流程（downloadAndUploadOnce 的 c189 分支）=====
async function downloadAndUploadC189(settings, up, bvid, title, env, manual, download, expectedSize, deadlineMs) {
  const upLabel = up.name || up.mid;
  const heartbeatFn = function () { return touchCheckLock(env); };
  await touchCheckLock(env);
  // 1. 缓冲整个视频（分片上传需要全文件 MD5 与精确大小；默认 maxDownloadMB=50 内存可控）
  if (expectedSize > 100 * 1024 * 1024) {
    const err = new Error('视频太大（约 ' + (expectedSize / 1024 / 1024).toFixed(0) + 'MB），天翼直传模式缓冲上限 100MB（Cloudflare Worker 内存 128MB），未下载');
    err.stage = 'download';
    err.noRetry = true;
    throw err;
  }
  const reader = download.body.getReader();
  const chunks = [];
  let received = 0;
  let lastProg = 0;
  while (true) {
    if (Date.now() > deadlineMs) {
      const err = new Error('下载+上传总耗时超过 ' + (Number(settings.maxStreamMinutes) || 12) + ' 分钟上限（Cloudflare Worker 运行时长限制），已中止');
      err.noRetry = true;
      throw err;
    }
    const part = await reader.read();
    if (part.done) break;
    chunks.push(part.value);
    received += part.value.byteLength || part.value.length || 0;
    if (received > 100 * 1024 * 1024) {
      const err = new Error('视频实际超过 100MB（已接收 ' + (received / 1024 / 1024).toFixed(0) + 'MB），天翼直传模式无法处理');
      err.stage = 'download';
      err.noRetry = true;
      throw err;
    }
    if (manual && Date.now() - lastProg > 2000) {
      lastProg = Date.now();
      await writeDlProgress(env, { stage: 'download', message: '下载中...', bytes: received, total: expectedSize, percent: expectedSize ? Math.min(85, Math.round(received / expectedSize * 85)) : null });
    }
  }
  const u8 = new Uint8Array(received);
  let off = 0;
  for (let i = 0; i < chunks.length; i++) { u8.set(chunks[i], off); off += chunks[i].byteLength; }
  if (received === 0) {
    const err = new Error('下载接口未返回任何视频数据（0 字节）');
    err.stage = 'download';
    throw err;
  }
  if (expectedSize > 0 && received < expectedSize - 1024) {
    const err = new Error('下载流提前结束：实际 ' + received + ' / 期望 ' + expectedSize + ' 字节，视频不完整');
    err.stage = 'download';
    throw err;
  }
  // 2. 目录解析（油猴版同款）：目标目录下存在同名UP主文件夹则优先；
  //    不存在时传「默认目录」（可配置），未配置默认目录则传目标目录根
  let dirId = String(settings.c189DirId || '-11').trim() || '-11';
  let targetLabel = settings.c189DirPath || ('目录' + dirId);
  const fbId = String(settings.c189FallbackDirId || '').trim();
  const fbPath = settings.c189FallbackDirPath || '';
  const upName = sanitize(up.name || up.mid || String(up.mid));
  try {
    const hit = await c189FindSubFolder(env, settings, dirId, upName);
    if (hit.exists) {
      dirId = hit.id;
      targetLabel = (settings.c189DirPath || '') + '/' + upName + '/';
    } else if (fbId) {
      dirId = fbId;
      targetLabel = fbPath || ('目录' + fbId);
      await addLog(env, 'info', '[' + upLabel + '] 天翼目标目录下无同名UP主文件夹，传到默认目录：' + targetLabel);
    } else {
      await addLog(env, 'info', '[' + upLabel + '] 天翼目标目录下无同名UP主文件夹（未配置默认目录），传到目标目录根：' + targetLabel);
    }
  } catch (eDir) {
    await addLog(env, 'warn', '[' + upLabel + '] 天翼UP主目录探测失败（传默认目录）：' + (eDir && eDir.message || eDir));
  }
  // 3. 同名文件已存在视为上传成功（防上次提交后中断导致重复上传）
  const fileBaseName = sanitize(title) + '_' + bvid + '.mp4';
  const wantName = c189SafeFileName(fileBaseName).name;
  try {
    const listing = await c189ListDir(env, settings, dirId);
    const dup = listing.files.find(function (f) { return f.name === wantName; });
    if (dup) {
      if (manual) await writeDlProgress(env, { stage: 'done', message: '文件已存在，跳过上传', percent: 100 });
      await addLog(env, 'info', '[' + upLabel + '] 天翼云盘已存在同名文件，跳上传：' + targetLabel + wantName);
      return { dest: '天翼云盘:' + targetLabel + wantName, fileName: wantName };
    }
  } catch (eList) {
    await addLog(env, 'warn', '[' + upLabel + '] 天翼目录清点失败（忽略，继续上传）：' + (eList && eList.message || eList));
  }
  // 4. 上传
  if (manual) await writeDlProgress(env, { stage: 'upload', message: '上传中...', bytes: 0, total: received, percent: 85 });
  let result;
  try {
    result = await c189UploadBlob(env, settings, fileBaseName, u8, dirId, function (sent, total) {
      if (manual) writeDlProgress(env, { stage: 'upload', message: '上传中...', bytes: sent, total: total, percent: 85 + Math.min(14, Math.round(sent / total * 14)) }).catch(function () {});
    }, heartbeatFn);
  } catch (eUp) {
    const msg = String(eUp && eUp.message || eUp);
    if (/Cookie|登录/.test(msg)) {
      const err = new Error('天翼云盘上传失败：' + msg);
      err.noRetry = true;
      throw err;
    }
    const err2 = new Error('天翼云盘上传失败：' + msg);
    err2.stage = 'upload';
    throw err2;
  }
  const dest = '天翼云盘:' + targetLabel + result.fileName;
  if (manual) await writeDlProgress(env, { stage: 'done', message: '上传完成', percent: 100 });
  await addLog(env, 'info', '[' + upLabel + '] 已上传（天翼云盘' + (result.instant ? '·秒传' : '') + '）：' + targetLabel + result.fileName);
  if (!manual) {
    try {
      await appendSuccessLogToWebdav(settings, {
        mid: up.mid,
        upName: up.name || up.mid,
        title: title,
        bvid: bvid,
        videoUrl: 'https://www.bilibili.com/video/' + bvid,
        webdavPath: dest,
        message: '监控到更新并成功下载上传（天翼云盘直传）'
      });
    } catch (e) {
      await addLog(env, 'error', '下载成功日志写入失败：' + (e && e.message || e));
    }
    try {
      await saveDownloadSuccessD1(env, {
        t: Date.now(),
        mid: up.mid,
        upName: up.name || up.mid,
        title: title,
        bvid: bvid,
        videoUrl: 'https://www.bilibili.com/video/' + bvid,
        webdavPath: dest
      });
    } catch (e) {
      await addLog(env, 'error', 'D1下载成功日志写入失败：' + (e && e.message || e));
    }
  }
  return { dest: dest, fileName: result.fileName };
}

// 外层包装：下载接口偶发抽风（HTTP 5xx/403/567 等，多为 CDN 对 Vercel 出口 IP 的间歇性风控）
// 或 WebDAV PUT 返回 404（目录丢失）时自动重试，最多 5 次。
// 退避 5s/15s/30s/60s：风控与网关超时都是几十秒级的抖动窗口，固定 5 秒往往在窗口内连撞。
async function downloadAndUploadVideo(settings, up, bvid, title, env, manual) {
  const maxAttempts = 5;
  const backoffMs = [5000, 15000, 30000, 60000];
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await downloadAndUploadOnce(settings, up, bvid, title, env, manual, attempt > 1);
    } catch (e) {
      const retryable = e && !e.noRetry && (e.stage === 'download' || e.stage === 'upload404');
      if (!retryable || attempt === maxAttempts) throw e;
      const wait = backoffMs[Math.min(attempt - 1, backoffMs.length - 1)];
      await addLog(env, 'info', '[' + (up.name || up.mid) + '] ' + String(e && e.message || e) + '，' + Math.round(wait / 1000) + ' 秒后自动重试（第 ' + (attempt + 1) + '/' + maxAttempts + ' 次）');
      await sleepMs(wait);
    }
  }
}

async function downloadAndUploadOnce(settings, up, bvid, title, env, manual, retried) {
  if (!settings.webdavUrl) throw new Error('未配置 WebDAV 地址');
  var videoUrl = 'https://www.bilibili.com/video/' + bvid;
  var apiUrl = settings.downloadApi + encodeURIComponent(videoUrl);
  if (manual) await writeDlProgress(env, { stage: 'start', message: '准备下载...', percent: 1 });
  // 取流方式：让 Vercel 只做「解析 + 302」，真正的字节由本 Worker 去 CDN 拉。
  // 原因：Vercel 边缘出口到 B站 CDN（upos）经常 403/567 或连接悬挂（Akamai/海外 COS 节点拒绝机房 IP），
  // 而它解析 playurl（api.bilibili.com）稳定可用（实测 0.85s 返回 302）。
  // 这样既绕开 Vercel 出口风控，也不受 Edge 函数约 25s 的时长上限限制。
  var useRedirect = !/[?&]mode=/.test(apiUrl);
  var redirectUrl = useRedirect ? apiUrl + (apiUrl.indexOf('?') >= 0 ? '&' : '?') + 'mode=redirect' : apiUrl;
  var download = await fetch(redirectUrl, {
    method: 'GET',
    redirect: 'manual',
    headers: { 'User-Agent': UA, 'X-Bili-Cookie': String(settings.cookie || '') }
  });
  // 302 → 自己去 CDN 取流（不带 Cookie，只带 UA + Referer，避免把登录态发给 CDN）
  var loc = (download.status >= 300 && download.status < 400) ? download.headers.get('location') : '';
  if (loc) {
    try { if (download.body) await download.body.cancel(); } catch (eL) {}
    download = await fetch(loc, {
      method: 'GET',
      headers: { 'User-Agent': UA, 'Referer': 'https://www.bilibili.com/' }
    });
  }
  if (!download.ok) {
    // 失败时把响应体与关键来源头一起记进日志：567 这类非标准码不写明源头根本没法判断
    var errBody = '';
    try { errBody = String(await download.text()).slice(0, 300); } catch (eR) {}
    var srcHint = [];
    ['x-vercel-error', 'x-vercel-id', 'server', 'cf-ray', 'x-cache', 'via', 'x-trace-id'].forEach(function (h) {
      var hv = download.headers.get(h);
      if (hv) srcHint.push(h + '=' + String(hv).slice(0, 50));
    });
    var httpErr = new Error('下载接口 HTTP ' + download.status
      + (errBody ? '：' + truncate(errBody.replace(/\s+/g, ' '), 160) : '')
      + (srcHint.length ? '（' + srcHint.join(', ') + '）' : ''));
    httpErr.stage = 'download';
    throw httpErr;
  }
  if (!download.body) {
    var noBodyErr = new Error('下载接口未返回内容');
    noBodyErr.stage = 'download';
    throw noBodyErr;
  }
  // 下载接口失败时经常返回 HTTP 200 + JSON/HTML 错误页，而不是视频流。
  // 不校验的话会把错误页当成 mp4 传上去，表现为“没下载成功但也没报失败”。
  var dlType = String(download.headers.get('content-type') || '').toLowerCase();
  if (/json|html|xml|text\/plain/.test(dlType)) {
    var errPreview = '';
    try { errPreview = String(await download.text()).slice(0, 300); } catch (e0) {}
    var typeErr = new Error('下载接口未返回视频（Content-Type: ' + dlType + '）：' + truncate(errPreview, 200));
    typeErr.stage = 'download';
    throw typeErr;
  }
  // 下载接口（Vercel Edge 流式代理）会剥离 Content-Length，改用其透传的 X-Content-Length 头兜底。
  var expectedSize = Number(download.headers.get('content-length') || download.headers.get('x-content-length') || 0);
  // 超大视频跳过：慢速下载会长时间占用 Worker 运行时长（平台有限制），还会拖住其他 UP 的检查。
  var maxMB = Number(settings.maxDownloadMB) || 0;
  if (maxMB > 0 && expectedSize > maxMB * 1024 * 1024) {
    var bigErr = new Error('视频太大（约 ' + (expectedSize / 1024 / 1024).toFixed(0) + 'MB，超过 ' + maxMB + 'MB 上限），未自动下载');
    bigErr.stage = 'download';
    bigErr.noRetry = true;
    throw bigErr;
  }
  // “下载+上传”总耗时上限：超过即中止，明确报错而不是等平台掐断。
  var maxStreamMinutes = Number(settings.maxStreamMinutes) || 12;
  var deadlineMs = Date.now() + maxStreamMinutes * 60000;
  // 全局上传方式二选一：c189 = 天翼云盘直传；webdav = 默认 WebDAV
  if (settings.uploadTarget === 'c189') {
    return await downloadAndUploadC189(settings, up, bvid, title, env, manual, download, expectedSize, deadlineMs);
  }
  var base = String(settings.webdavUrl).replace(/\/+$/, '');
  var logUser = settings.logWebdavUser || settings.webdavUser || '';
  var logPass = settings.logWebdavPass || settings.webdavPass || '';
  if (!logUser || !logPass) throw new Error('WebDAV凭据缺失：请填写 WebDAV 用户名和密码');
  var auth = base64Encode(logUser + ':' + logPass);
  var upFolderName = sanitize(up.name || up.mid || String(up.mid));
  var upFolder = encodeURIComponent(upFolderName);
  var folder = '';
  var folderName = '';
  var folderFromIndex = false;
  // 优先使用 WebDAV 根路径下现成的同名UP主文件夹；不存在时进入默认子文件夹，并在其中创建/使用UP主文件夹。
  var cachedFolder = await getUpFolderIndex(env, up.mid);
  if (cachedFolder) {
    folder = encodeURIComponent(cachedFolder);
    folderName = cachedFolder;
    folderFromIndex = true;
  } else if (await webdavFolderExists(base, upFolder, auth)) {
    folder = upFolder;
    folderName = upFolderName;
    await setUpFolderIndex(env, up.mid, up.name || up.mid, upFolderName);
  } else {
    var defaultFolderRaw = sanitize(settings.webdavDefaultFolder || '默认');
    var defaultFolder = encodeURIComponent(defaultFolderRaw);
    // 没有与UP主同名的现成文件夹时，进入默认子文件夹，并在其中再套一层UP主文件夹。
    await ensureWebdavFolder(base, defaultFolder, auth);
    await ensureWebdavFolder(base, defaultFolder + '/' + upFolder, auth);
    folder = defaultFolder + '/' + upFolder;
    folderName = defaultFolderRaw + '/' + upFolderName;
  }
  // 文件名始终为“视频标题_BV号”；默认目录通过UP主子文件夹区分。
  var fileBaseName = sanitize(title) + '_' + bvid + '.mp4';
  var filename = encodeURIComponent(fileBaseName);
  var dest = base + '/' + folder + '/' + filename;
  var uploadHeaders = { 'Authorization': 'Basic ' + auth, 'User-Agent': UA, 'Content-Type': 'application/octet-stream' };
  var upload;
  var uploadThrew = '';
  // 目标文件已存在且大小一致视为上传成功：避免上次上传实际已写入但状态码异常时被反复重下重传。
  var preSize = await webdavRemoteSize(base, folder, filename, auth);
  var preDone = preSize !== -2 && (expectedSize <= 0 || preSize <= 0 || Math.abs(preSize - expectedSize) <= 1024);
  if (preDone) {
    if (manual) await writeDlProgress(env, { stage: 'done', message: '文件已存在，跳过上传', percent: 100 });
    await addLog(env, 'info', '[' + (up.name || up.mid) + '] 目标文件已存在，跳上传：' + folderName + '/' + fileBaseName);
    upload = { status: 200 };
  } else {
    var upState = { sent: 0, tail: null, deadlineHit: false };
    var heartbeatFn = function () { return touchCheckLock(env); };
    await touchCheckLock(env);
    try {
      if (manual && typeof download.body.tee === 'function') {
        var branches = download.body.tee();
        var uploadStream = makeCountingUploadStream(branches[0], upState, 1024, deadlineMs, heartbeatFn);
        var progressStream = branches[1];
        var total = expectedSize;
        var progressPromise = (async function () {
          var reader = progressStream.getReader();
          var downloaded = 0;
          var last = 0;
          while (true) {
            var part = await reader.read();
            if (part.done) break;
            downloaded += part.value.byteLength || part.value.length || 0;
            if (Date.now() - last > 1000) {
              last = Date.now();
              var pct = total ? Math.min(99, Math.round((downloaded / total) * 85) + 10) : null;
              await writeDlProgress(env, { stage: 'download', message: '下载中...', bytes: downloaded, total: total, percent: pct });
            }
          }
          await writeDlProgress(env, { stage: 'upload', message: '上传中...', bytes: downloaded, total: total, percent: total ? 90 : null });
        })();
        upload = await fetch(dest, { method: 'PUT', headers: uploadHeaders, body: uploadStream });
        await progressPromise;
      } else {
        if (manual) await writeDlProgress(env, { stage: 'upload', message: '上传中...', percent: null });
        var countedStream = makeCountingUploadStream(download.body, upState, 1024, deadlineMs, heartbeatFn);
        upload = await fetch(dest, { method: 'PUT', headers: uploadHeaders, body: countedStream });
      }
    } catch (e) {
      // 长视频上传容易被中间层超时掐断连接，此时服务端可能已经写入完成，不能直接判定失败。
      if (upState.deadlineHit) {
        uploadThrew = '下载+上传总耗时超过 ' + maxStreamMinutes + ' 分钟上限（Cloudflare Worker 运行时长限制），已中止；建议检查下载接口速度或设置 maxDownloadMB 跳过超大视频';
      } else {
        uploadThrew = String(e && e.message || e);
      }
      upload = null;
    }
  }
  var uploadOk;
  if (upload) {
    // OpenList 等 WebDAV 服务的上传状态码不可靠（经常 5xx/405 但文件已写入），一律按成功处理；
    // 唯一例外是 404：它通常意味着目标目录/路径不存在，文件几乎不可能写进去，必须回查确认。
    if (upload.status === 404) {
      var confirm404 = await confirmWebdavUpload(base, folder, filename, auth, expectedSize, upState);
      if (confirm404.ok) {
        uploadOk = true;
        await addLog(env, 'info', '[' + (up.name || up.mid) + '] WebDAV 返回 HTTP 404，但远端文件已确认写入，按成功处理：' + folderName + '/' + fileBaseName);
      } else {
        if (folderFromIndex) {
          await deleteUpFolderIndex(env, up.mid);
          await addLog(env, 'error', '[' + (up.name || up.mid) + '] 索引中的UP主文件夹已失效，已清除索引，下次将重新探测：' + folderName);
        }
        await ensureWebdavFolder(base, folder, auth);
        var err404 = new Error('WebDAV 上传返回 HTTP 404（目标目录不存在或路径无效），文件未写入');
        err404.stage = 'upload404';
        if (manual) await writeDlProgress(env, { stage: 'error', message: err404.message, percent: 0 });
        throw err404;
      }
    } else {
      uploadOk = true;
      if (upload.status < 200 || upload.status >= 300) {
        await addLog(env, 'info', '[' + (up.name || up.mid) + '] WebDAV 返回 HTTP ' + upload.status + '（OpenList 等服务状态码不可靠，按成功处理）：' + folderName + '/' + fileBaseName);
      }
    }
  } else {
    // 请求本身没完成（连不上 WebDAV 或上传中断）：
    // 先回查远端文件（带列表延迟重试与尾部内容抽查），查到了仍按成功处理；
    // 查不到时若本地字节已全部发出，说明数据完整送达、只是响应阶段断开，同样按成功处理；
    // 只有字节数明显没发完（确定中断）或完全连不上，才判定失败。
    var confirm = await confirmWebdavUpload(base, folder, filename, auth, expectedSize, upState);
    if (confirm.ok) {
      uploadOk = true;
      await addLog(env, 'info', '[' + (up.name || up.mid) + '] 上传连接中断，但远端文件已确认写入，按成功处理：' + folderName + '/' + fileBaseName);
    } else if (expectedSize > 0 && upState.sent >= expectedSize - 1024) {
      uploadOk = true;
      await addLog(env, 'info', '[' + (up.name || up.mid) + '] 上传响应中断，但数据已完整发出（' + upState.sent + ' 字节），按成功处理：' + folderName + '/' + fileBaseName);
    } else {
      uploadOk = false;
    }
  }
  if (!uploadOk) {
    if (folderFromIndex) {
      await deleteUpFolderIndex(env, up.mid);
      await addLog(env, 'error', '[' + (up.name || up.mid) + '] 索引中的UP主文件夹已失效，已清除索引，下次将重新探测：' + folderName);
    }
    // 连接失败时补建目录，下一轮重试时可直接成功。
    await ensureWebdavFolder(base, folder, auth);
    // 清理可能残留的半截文件，避免下次误判为已存在。
    try { await fetch(dest, { method: 'DELETE', headers: { 'Authorization': 'Basic ' + auth, 'User-Agent': UA } }); } catch (e7) {}
    var uploadErr = uploadThrew ? ('WebDAV 上传失败（连接中断或上传未完成）：' + uploadThrew) : 'WebDAV 上传失败（连接中断或上传未完成）';
    if (manual) await writeDlProgress(env, { stage: 'error', message: uploadErr, percent: 0 });
    var err = new Error(uploadErr);
    err.stage = 'upload';
    if (upState && upState.deadlineHit) err.noRetry = true;
    throw err;
  }
  // 下载流提前结束（实际发出的字节明显少于期望大小）→ 上传的是截断视频，视为失败并清理残留文件。
  if (upState && upState.sent === 0) {
    try { await fetch(dest, { method: 'DELETE', headers: { 'Authorization': 'Basic ' + auth, 'User-Agent': UA } }); } catch (e5) {}
    var emptyErr = new Error('下载接口未返回任何视频数据（0 字节）');
    emptyErr.stage = 'download';
    if (manual) await writeDlProgress(env, { stage: 'error', message: emptyErr.message, percent: 0 });
    throw emptyErr;
  }
  if (upState && expectedSize > 0 && upState.sent > 0 && upState.sent < expectedSize - 1024) {
    try { await fetch(dest, { method: 'DELETE', headers: { 'Authorization': 'Basic ' + auth, 'User-Agent': UA } }); } catch (e6) {}
    var truncErr = new Error('下载流提前结束：实际 ' + upState.sent + ' / 期望 ' + expectedSize + ' 字节，视频不完整');
    truncErr.stage = 'download';
    if (manual) await writeDlProgress(env, { stage: 'error', message: truncErr.message, percent: 0 });
    throw truncErr;
  }
  if (manual) await writeDlProgress(env, { stage: 'done', message: '上传完成', percent: 100 });
  await addLog(env, 'info', '[' + (up.name || up.mid) + '] 已上传：' + folderName + '/' + fileBaseName);
    if (!manual) {
    try {
      await appendSuccessLogToWebdav(settings, {
        mid: up.mid,
        upName: up.name || up.mid,
        title: title,
        bvid: bvid,
        videoUrl: videoUrl,
        webdavPath: dest,
        message: '监控到更新并成功下载上传'
      });
    } catch (e) {
      await addLog(env, 'error', '下载成功日志写入失败：' + (e && e.message || e));
    }
    try {
      await saveDownloadSuccessD1(env, {
        t: Date.now(),
        mid: up.mid,
        upName: up.name || up.mid,
        title: title,
        bvid: bvid,
        videoUrl: videoUrl,
        webdavPath: dest
      });
    } catch (e) {
      await addLog(env, 'error', 'D1下载成功日志写入失败：' + (e && e.message || e));
    }
  }
}

// 提取动态里的图片：图文动态(major.draw.items[].src)、opus 图文(major.opus.pics[].url)；
// 转发动态自身没有图时取原动态(orig)的图。
function dynPicsOf(item) {
  var out = [];
  function collect(node) {
    var mod = node && node.modules && node.modules.module_dynamic ? node.modules.module_dynamic : null;
    if (!mod) return;
    var major = mod.major || {};
    var draw = (major.draw && major.draw.items) || [];
    for (var i = 0; i < draw.length; i++) {
      var it = draw[i] || {};
      var u = it.src || it.url || '';
      if (u) out.push(u);
    }
    var opus = (major.opus && major.opus.pics) || [];
    for (var k = 0; k < opus.length; k++) {
      var p = opus[k] || {};
      var pu = p.url || p.src || '';
      if (pu) out.push(pu);
    }
  }
  collect(item);
  if (!out.length && item && item.orig) collect(item.orig);
  return out;
}

function extractDynamicInfo(item) {
  const mod = item && item.modules && item.modules.module_dynamic ? item.modules.module_dynamic : {};
  const author = item && item.modules && item.modules.module_author ? (item.modules.module_author.name || '') : '';
  const archive = mod.major && mod.major.archive ? mod.major.archive : null;
  let text = (mod.desc && mod.desc.text) || (archive && archive.desc) || '';
  const bvid = archive && archive.bvid ? archive.bvid : '';
  const title = archive && archive.title ? archive.title : '';
  const pics = dynPicsOf(item);
  return {
    id: String(item && (item.id_str || item.id) || ''),
    type: item && item.type ? item.type : '动态',
    author: author,
    text: stripHtml(text).replace(/\s+/g, ' ').trim(),
    bvid: bvid,
    title: title,
    pics: pics,
    cover: (archive && archive.cover) || pics[0] || ''
  };
}

function handledKey(up, bvid) {
  return String(up && up.mid || '') + ':' + String(bvid || '');
}

// 同一次检查中按 (UP主, BV号) 记录每个动作是否已执行，避免视频与动态重复通知/下载；
// 已完成的通知不会因后续下载失败而在下一轮重复发送，未完成的下载仍会在下一轮重试。
function handledEntry(handled, up, bvid) {
  if (!handled) return null;
  var key = handledKey(up, bvid);
  if (!handled[key]) handled[key] = { notifyDone: false, notifyTried: false, downloadDone: false, downloadTried: false };
  return handled[key];
}

// 跨轮次的持久去重记录：lastSeen[mid].handled[bvid] = { n: 通知已成功, d: 下载已成功 }
// 这样即使投稿视频与动态视频不在同一轮检查里出现，也只会通知/下载一次。
function isHandled(store, bvid, field) {
  if (!store || !bvid) return false;
  var rec = store[String(bvid)];
  return !!(rec && typeof rec === 'object' && rec[field]);
}
function markHandled(store, bvid, field) {
  if (!store || !bvid) return;
  var key = String(bvid);
  if (!store[key] || typeof store[key] !== 'object') store[key] = {};
  store[key][field] = 1;
}
// 只保留最近若干个BV，避免 lastSeen 无限膨胀
function capHandled(store, max) {
  if (!store || typeof store !== 'object') return;
  var keys = Object.keys(store);
  var limit = max || 40;
  while (keys.length > limit) delete store[keys.shift()];
}

async function performOnce(entry, doneKey, triedKey, fn) {
  if (entry) {
    if (entry[doneKey] || entry[triedKey]) return false;
    entry[triedKey] = true;
  }
  await fn();
  if (entry) entry[doneKey] = true;
  return true;
}

async function handleVideo(item, up, settings, env, handled, persist) {
  const bvid = String(item.bvid || '');
  if (!bvid) return false;
  const entry = handledEntry(handled, up, bvid);
  const needNotify = up.notify !== false && !!settings.wecomWebhook;
  const needDownload = up.download !== false;
  const notifyDone = !!(entry && entry.notifyDone) || isHandled(persist, bvid, 'n');
  const downloadDone = !!(entry && entry.downloadDone) || isHandled(persist, bvid, 'd');
  if ((notifyDone || downloadDone) && (!needNotify || notifyDone) && (!needDownload || downloadDone)) {
    await addLog(env, 'info', '[' + (up.name || up.mid) + '] 同一BV已处理，跳过重复通知和下载：' + bvid);
    return false;
  }
  const title = item.title || '无标题';
  const author = item.author || up.name || up.mid;
  const url = 'https://www.bilibili.com/video/' + bvid;
  // 下载/上传失败不再阻断后续流程：先把错误记下来，供通知提示和上抛使用。
  var uploadError = '';
  if (needDownload && !downloadDone) {
    try {
      var didDownload = await performOnce(entry, 'downloadDone', 'downloadTried', function () {
        return downloadAndUploadVideo(settings, up, bvid, title, env);
      });
      if (didDownload) markHandled(persist, bvid, 'd');
    } catch (e) {
      uploadError = String(e && e.message || e);
      await addLog(env, 'error', '[' + (up.name || up.mid) + '] 视频下载上传失败：' + uploadError + '（BV ' + bvid + '）');
    }
  }
  if (needNotify && !notifyDone) {
    var didNotify = await performOnce(entry, 'notifyDone', 'notifyTried', function () {
      var videoLines = uploadError ? [uploadError.indexOf('视频太大') >= 0 ? '该视频太大，未自动下载' : '该视频上传失败', '原因：' + truncate(uploadError, 120)] : null;
      // 图文卡片：标题 + 封面，点开跳转视频页（企微群机器人不支持直接发视频）
      return notifyRich(settings.wecomWebhook, {
        kind: '新视频',
        author: author,
        title: title,
        url: url,
        pic: item.pic || item.cover || '',
        extraLines: videoLines
      }, env);
    });
    if (didNotify) markHandled(persist, bvid, 'n');
  }
  if (uploadError) throw new Error(uploadError);
  return true;
}

async function handleDynamic(item, up, settings, env, handled, persist) {
  const info = extractDynamicInfo(item);
  if (!info.bvid) return false;
  const bvid = String(info.bvid);
  const entry = handledEntry(handled, up, bvid);
  const needNotify = up.notify !== false && !!settings.wecomWebhook;
  const needDownload = up.download !== false;
  const notifyDone = !!(entry && entry.notifyDone) || isHandled(persist, bvid, 'n');
  const downloadDone = !!(entry && entry.downloadDone) || isHandled(persist, bvid, 'd');
  if ((notifyDone || downloadDone) && (!needNotify || notifyDone) && (!needDownload || downloadDone)) {
    await addLog(env, 'info', '[' + (up.name || up.mid) + '] 动态与已处理视频为同一BV，跳过重复通知和下载：' + bvid);
    return false;
  }
  const url = /^\d+$/.test(info.id) ? 'https://t.bilibili.com/' + info.id : 'https://space.bilibili.com/' + String(up.mid) + '/dynamic';
  const text = info.text || info.type || '（无文字）';
  var uploadError = '';
  if (needDownload && !downloadDone) {
    try {
      var didDownload = await performOnce(entry, 'downloadDone', 'downloadTried', function () {
        return downloadAndUploadVideo(settings, up, bvid, info.title || info.text || info.id, env);
      });
      if (didDownload) markHandled(persist, bvid, 'd');
    } catch (e) {
      uploadError = String(e && e.message || e);
      await addLog(env, 'error', '[' + (up.name || up.mid) + '] 动态视频下载上传失败：' + uploadError + '（BV ' + bvid + '）');
    }
  }
  if (needNotify && !notifyDone) {
    var didNotify = await performOnce(entry, 'notifyDone', 'notifyTried', function () {
      var dynLines = uploadError ? [uploadError.indexOf('视频太大') >= 0 ? '该视频太大，未自动下载' : '该视频上传失败', '原因：' + truncate(uploadError, 120)] : null;
      return notifyRich(settings.wecomWebhook, {
        kind: '新动态',
        author: info.author || up.name || up.mid,
        title: info.title || text,
        text: info.title ? text : '',
        url: url,
        pic: info.cover,
        extraLines: dynLines
      }, env);
    });
    if (didNotify) markHandled(persist, bvid, 'n');
  }
  if (uploadError) throw new Error(uploadError);
  return true;
}

// 纯图片/图文动态通知：不下载，只发图文卡片（文字 + 首图封面，点击跳动态页），
// 图片再用 image 消息逐张发出来。一轮最多 3 条、每条最多 4 张，避免一次性刷屏。
async function handleImageDynamics(fresh, up, settings, env, result, next) {
  if (!settings.wecomWebhook || up.notify === false) return;
  var todo = [];
  for (var i = 0; i < fresh.length; i++) {
    var info = extractDynamicInfo(fresh[i]);
    if (info.bvid) continue;                        // 视频动态走 handleDynamic（含下载）
    if (!info.pics.length && !info.text) continue;   // 纯转发/无内容不打扰
    todo.push({ item: fresh[i], info: info });
  }
  if (!todo.length) return;
  todo = todo.slice(0, 3).reverse();                // 最新 3 条，按时间正序发
  for (var j = 0; j < todo.length; j++) {
    var t = todo[j];
    var dynKey = 'dyn_' + String(t.info.id || '');
    if (isHandled(next.handled, dynKey, 'n')) continue;
    var dynUrl = /^\d+$/.test(t.info.id) ? 'https://t.bilibili.com/' + t.info.id : 'https://space.bilibili.com/' + String(up.mid) + '/dynamic';
    try {
      await notifyRich(settings.wecomWebhook, {
        kind: t.info.pics.length ? '新图文动态' : '新动态',
        author: t.info.author || up.name || up.mid,
        title: t.info.text || '（图片动态）',
        url: dynUrl,
        pic: t.info.cover,
        pics: t.info.pics
      }, env);
      markHandled(next.handled, dynKey, 'n');
      result.dynamics.push({ up: up.name || up.mid, id: t.info.id, type: t.item.type || '动态', bvid: '' });
    } catch (e) {
      await addLog(env, 'error', '[' + (up.name || up.mid) + '] 图文动态通知失败：' + String(e && e.message || e));
    }
  }
}

async function checkVideos(up, settings, old, next, result, handled, env, srcStats) {
  const data = await fetchVideos(up.mid, settings.cookie, settings.rsshubBase, env, up.name || up.mid, settings, srcStats);
  if (!data || data.code !== 0 || !data.data) throw new Error('视频接口风控：code ' + (data && data.code) + ' ' + (data && data.message || '返回异常') + '（请使用含 buvid3/buvid4/SESSDATA 的完整Cookie，并降低检查频率）');
  const list = (data.data.list && data.data.list.vlist) || [];
  const first = list[0];
  if (!first) return;
  const currentBvids = list.map(function(item) { return String(item.bvid || ''); }).filter(Boolean);
  var history = Array.isArray(old.videoHistory) ? old.videoHistory.slice() : [];
  function rememberHistory() {
    var seen = {};
    var merged = [];
    function add(bvid) {
      bvid = String(bvid || '');
      if (bvid && !seen[bvid]) {
        seen[bvid] = true;
        merged.push(bvid);
      }
    }
    currentBvids.forEach(add);
    history.forEach(add);
    next.videoHistory = merged.slice(0, 30);
  }
  if (!old.video) {
    next.video = first.bvid;
    next.videoTitle = first.title || '';
    rememberHistory();
    if (settings.notifyOnFirstRun && up.notify !== false && settings.wecomWebhook) {
      try {
        await sendWeCom(settings.wecomWebhook, '首次解析视频', up.name || up.mid, first.title || first.bvid, 'https://www.bilibili.com/video/' + first.bvid, env);
        markHandled(next.handled, first.bvid, 'n');
      } catch (e) {
        await addLog(env, 'error', '[' + (up.name || up.mid) + '] 首次解析视频通知失败：' + String(e.message || e));
      }
    }
    await addLog(env, 'info', '[' + (up.name || up.mid) + '] 首次成功解析，已记录视频基线，不下载：' + (first.title || first.bvid));
    return;
  }
  const foundOld = currentBvids.indexOf(String(old.video)) >= 0;
  var fresh = [];
  if (foundOld) {
    for (const item of list) {
      if (String(item.bvid) === String(old.video)) break;
      fresh.push(item);
    }
  } else {
    var firstKnown = history.indexOf(String(first.bvid)) >= 0;
    if (!history.length || firstKnown) {
      next.video = first.bvid;
      next.videoTitle = first.title || '';
      rememberHistory();
      await addLog(env, 'info', '[' + (up.name || up.mid) + '] 最新视频可能已下架或列表变化，已重新记录基线，不触发通知或下载');
      return;
    }
    fresh.push(first);
  }
  if (!fresh.length) {
    next.video = first.bvid;
    next.videoTitle = first.title || '';
    rememberHistory();
    return;
  }
  const latest = fresh[0];
  try {
    var didHandleVideo = await handleVideo(latest, up, settings, env, handled, next.handled);
    if (didHandleVideo) result.videos.push({ up: up.name || up.mid, bvid: latest.bvid, title: latest.title || '' });
  } catch (e) {
    // 通知已完成、仅上传失败时也照常推进基线，避免同一个视频每轮反复重试形成死循环。
    const msg = '[' + (up.name || up.mid) + '] 视频处理失败：' + String(e.message || e);
    result.errors.push(msg);
    await addLog(env, 'error', msg + '（已记录最新视频，不再重复处理）');
  }
  next.video = first.bvid;
  next.videoTitle = first.title || '';
  rememberHistory();
}
async function checkDynamics(up, settings, old, next, result, handled, env, srcStats) {
  const data = await fetchDynamics(up.mid, settings.cookie, settings.rsshubBase, env, settings, up.name || up.mid, srcStats);
  if (!data || data.code !== 0 || !data.data) throw new Error('动态接口风控：code ' + (data && data.code) + ' ' + (data && data.message || '返回异常') + '（请使用含 buvid3/buvid4/SESSDATA 的完整Cookie，并降低检查频率）');
  const items = data.data.items || [];
  var latestVideoItem = null;
  for (var scanIndex = 0; scanIndex < items.length; scanIndex++) {
    var scanInfo = extractDynamicInfo(items[scanIndex]);
    if (scanInfo.bvid) { latestVideoItem = items[scanIndex]; break; }
  }
  if (latestVideoItem) {
    var latestInfo = extractDynamicInfo(latestVideoItem);
    next.dynVideo = latestInfo.bvid;
    next.dynVideoTitle = latestInfo.title || latestInfo.text || latestInfo.bvid;
  } else {
    next.dynVideo = '';
    next.dynVideoTitle = '';
  }
  const first = items[0];
  if (!first) { next.dyn = old.dyn || ''; return; }
  const firstId = String(first.id_str || first.id || '');
  if (!old.dyn) {
    next.dyn = firstId;
    if (latestVideoItem) {
      var firstInfo = extractDynamicInfo(latestVideoItem);
      if (settings.notifyOnFirstRun && up.notify !== false && settings.wecomWebhook && !isHandled(next.handled, firstInfo.bvid, 'n')) {
        try {
          var firstUrl = /^\d+$/.test(firstInfo.id) ? 'https://t.bilibili.com/' + firstInfo.id : 'https://space.bilibili.com/' + String(up.mid) + '/dynamic';
          await sendWeCom(settings.wecomWebhook, '首次解析动态', firstInfo.author || up.name || up.mid, firstInfo.title || firstInfo.text || firstInfo.bvid, firstUrl, env);
          markHandled(next.handled, firstInfo.bvid, 'n');
        } catch (e) {
          await addLog(env, 'error', '[' + (up.name || up.mid) + '] 首次解析动态通知失败：' + String(e.message || e));
        }
      }
      await addLog(env, 'info', '[' + (up.name || up.mid) + '] 首次成功解析动态，已记录动态视频基线：' + next.dynVideoTitle);
    } else {
      await addLog(env, 'info', '[' + (up.name || up.mid) + '] 首次成功解析动态，已记录动态基线');
    }
    return;
  }
  if (firstId === old.dyn) { next.dyn = firstId; return; }
  const foundOldDyn = items.some(function(item){ return String(item.id_str || item.id || '') === old.dyn; });
  if (!foundOldDyn) {
    next.dyn = firstId;
    await addLog(env, 'info', '[' + (up.name || up.mid) + '] 上次记录的动态已不在当前列表中（可能被删除或超出RSS返回范围），已重新记录动态基线，不触发通知或下载');
    return;
  }
  const fresh = [];
  for (const item of items) {
    if (String(item.id_str || item.id || '') === old.dyn) break;
    fresh.push(item);
  }
  var currentVideoBvid = String(next.video || old.video || '');
  var videoItems = fresh.filter(function(item) {
    var info = extractDynamicInfo(item);
    return !!info.bvid && String(info.bvid) !== currentVideoBvid;
  });
  if (!videoItems.length) {
    // 没有新的视频动态时，纯图片/图文动态同样要通知（此前这类动态会被静默跳过）
    await handleImageDynamics(fresh, up, settings, env, result, next);
    next.dyn = firstId;
    return;
  }
  var newestVideo = videoItems[0];
  var newestInfo = extractDynamicInfo(newestVideo);
  try {
    var didHandleDynamic = await handleDynamic(newestVideo, up, settings, env, handled, next.handled);
    if (didHandleDynamic) result.dynamics.push({ up: up.name || up.mid, id: String(newestVideo.id_str || newestVideo.id || ''), type: newestVideo.type || '动态', bvid: newestInfo.bvid });
  } catch (e) {
    // 上传失败也要推进动态基线，否则每轮都会重新拉取并重复通知同一动态。
    var msg = '[' + (up.name || up.mid) + '] 动态视频处理失败：' + String(e.message || e);
    result.errors.push(msg);
    await addLog(env, 'error', msg + '（已记录最新动态，不再重复处理）');
  }
  next.dyn = firstId;
}
async function rawFetch(url, opts) {
  try {
    var resp = await fetch(url, opts || {});
    var text = await resp.text().catch(function(){ return ''; });
    return { status: resp.status, ok: resp.ok, contentType: (resp.headers.get('content-type') || ''), length: text.length, body: text.slice(0, 5000) };
  } catch (e) {
    return { status: 0, ok: false, contentType: '', length: 0, body: String(e && e.message || e) };
  }
}

function maskSettingsForDebug(s) {
  var c = Object.assign({}, s);
  if (c.cookie) c.cookie = '***masked*** length=' + String(c.cookie).length;
  if (c.webdavPass) c.webdavPass = '***masked***';
  return c;
}

async function debugInfo(env) {
  var out = { time: Date.now(), cookie: 'unset', settings: null, logs: [], lastSeen: null, lastRunAt: null, ups: [], errors: [] };
  try { out.settings = maskSettingsForDebug(await getSettings(env)); } catch (e) { out.errors.push('getSettings: ' + String(e && e.message || e)); }
  try { out.logs = env.BILI_MONITOR_D1 ? (await getLogsFromD1(env, '')).logs.slice(0, 50) : (await kvGet(env, 'logs', [])).slice(0, 50); } catch (e) { out.errors.push('logs: ' + String(e && e.message || e)); }
  try { out.lastSeen = await stateGet(env, 'lastSeen', {}); } catch (e) { out.errors.push('lastSeen: ' + String(e && e.message || e)); }
  try { out.lastRunAt = await stateGet(env, 'lastRunAt', null); } catch (e) { out.errors.push('lastRunAt: ' + String(e && e.message || e)); }
  var settings = null;
  try { settings = await getSettings(env); } catch (e) { return out; }
  var cookie = settings.cookie || '';
  out.cookie = cookie ? 'length=' + cookie.length + ' head=' + cookie.slice(0, 12) : 'empty';
  var rssBase = String(settings.rsshubBase || '');
  while (rssBase.slice(-1) === '/') rssBase = rssBase.slice(0, -1);
  var ups = (settings.ups || []).slice(0, 5);
  for (var i = 0; i < ups.length; i++) {
    var up = ups[i] || {};
    var mid = String(up.mid || '');
    var item = { mid: mid, name: up.name || '', videoBili: null, videoRss: null, dynBili: null, dynRss: null };
    try {
      item.videoBili = await rawFetch('https://api.bilibili.com/x/space/arc/search?mid=' + encodeURIComponent(mid) + '&ps=5&pn=1&tid=0&keyword=&order=pubdate', { headers: biliHeaders(cookie, 'https://space.bilibili.com/' + mid + '/video') });
    } catch (e) { item.videoBili = { status: 0, ok: false, body: String(e && e.message || e) }; }
    if (rssBase) {
      try { item.videoRss = await rawFetch(rssBase + '/bilibili/user/video/' + encodeURIComponent(mid), { headers: { 'User-Agent': UA, 'Accept': 'application/rss+xml, application/xml, text/xml, */*' } }); } catch (e) { item.videoRss = { status: 0, ok: false, body: String(e && e.message || e) }; }
      try { item.dynRss = await rawFetch(rssBase + '/bilibili/user/dynamic/' + encodeURIComponent(mid), { headers: { 'User-Agent': UA, 'Accept': 'application/rss+xml, application/xml, text/xml, */*' } }); } catch (e) { item.dynRss = { status: 0, ok: false, body: String(e && e.message || e) }; }
    }
    try {
      item.dynBili = await rawFetch('https://api.bilibili.com/x/polymer/web-dynamic/v1/feed/space?host_mid=' + encodeURIComponent(mid) + '&timezone_offset=-480&features=itemOpusStyle', { headers: biliHeaders(cookie, 'https://space.bilibili.com/' + mid + '/dynamic') });
    } catch (e) { item.dynBili = { status: 0, ok: false, body: String(e && e.message || e) }; }
    out.ups.push(item);
  }
  return out;
}


async function overview(env) {
  var settings = await getSettings(env);
  var lastSeen = await stateGet(env, 'lastSeen', {});
  var latest = {};
  var ups = settings.ups || [];
  for (var i = 0; i < ups.length; i++) {
    var u = ups[i] || {};
    var s = lastSeen[u.mid] || {};
    latest[u.mid] = { video: s.video || '', videoTitle: s.videoTitle || '', dynVideo: s.dynVideo || '', dynVideoTitle: s.dynVideoTitle || '' };
  }
  return { latest: latest };
}
// 并发保护：一轮检查（含大视频下载上传）可能耗时数分钟，若下一轮在上一轮保存 lastSeen 之前开始，
// 会读到旧状态，导致同一视频被重复通知、重复下载。用“心跳锁”跳过重叠的一轮：
// 进行中的检查会定期刷新锁时间戳，锁超过 CHECK_LOCK_STALE_MS 没有心跳才视为卡死
// （例如上一轮运行被重新部署/宕机中断，finally 没来得及清锁），卡死的锁最多 5 分钟自动恢复。
var CHECK_LOCK_STALE_MS = 5 * 60000;
var _lockHeartbeatAt = 0;
async function touchCheckLock(env) {
  var now = Date.now();
  if (now - _lockHeartbeatAt < 30000) return;
  _lockHeartbeatAt = now;
  try { await statePut(env, 'checkLock', now); } catch (e) {}
}

async function checkAll(env) {
  var lockAt = 0;
  try { lockAt = Number(await stateGet(env, 'checkLock', 0)) || 0; } catch (eL) {}
  if (lockAt && Date.now() - lockAt < CHECK_LOCK_STALE_MS) {
    var heldMin = Math.round((Date.now() - lockAt) / 6000) / 10;
    await addLog(env, 'info', '上一轮检查仍在进行中（已运行 ' + heldMin + ' 分钟），本轮跳过，防止重复通知/下载');
    return { videos: [], dynamics: [], errors: [], skipped: true };
  }
  _lockHeartbeatAt = 0;
  await touchCheckLock(env);
  try {
    return await checkAllInner(env);
  } finally {
    _lockHeartbeatAt = 0;
    try { await statePut(env, 'checkLock', 0); } catch (eL3) {}
  }
}

async function checkAllInner(env) {
  const settings = await getSettings(env);
  if (env.BILI_MONITOR_D1 && !preferredRsshubBase) {
    try {
      var prefRaw = await d1StateGet(env, 'preferredRsshub');
      if (prefRaw) {
        var pref = prefRaw;
        try { pref = JSON.parse(prefRaw); } catch (e2) {}
        preferredRsshubBase = String(pref || '').replace(/\/+$/, '');
        lastPersistedRsshub = preferredRsshubBase;
      }
    } catch (e3) {}
  }
  const oldMap = await stateGet(env, 'lastSeen', {});
  if (!env.BILI_MONITOR_D1) kvLogBuffer = await kvGet(env, 'logs', []);
  kvLogDirty = false;
  await addLog(env, 'info', '开始检查：' + settings.ups.length + ' 个UP主');
  const nextMap = {};
  const result = { videos: [], dynamics: [], errors: [] };
  const handledBvids = {};
  const srcStats = { video: {}, dyn: {}, fallbacks: [] };
  for (const up of settings.ups) {
    await touchCheckLock(env);
    const old = oldMap[up.mid] || {};
    nextMap[up.mid] = {
      video: old.video || '',
      videoTitle: old.videoTitle || '',
      videoHistory: Array.isArray(old.videoHistory) ? old.videoHistory.slice() : [],
      dyn: old.dyn || '',
      dynVideo: old.dynVideo || '',
      dynVideoTitle: old.dynVideoTitle || '',
      handled: Object.assign({}, (old.handled && typeof old.handled === 'object') ? old.handled : {})
    };
    if (up.monitorVideo !== false) {
      try {
        await checkVideos(up, settings, old, nextMap[up.mid], result, handledBvids, env, srcStats);
      } catch (e) {
        const msg = '[' + (up.name || up.mid) + '] 视频检查失败：' + String(e.message || e);
        result.errors.push(msg);
        await addLog(env, 'error', msg);
      }
    }
    if (up.monitorDynamic !== false) {
      try {
        await checkDynamics(up, settings, old, nextMap[up.mid], result, handledBvids, env, srcStats);
      } catch (e) {
        const msg = '[' + (up.name || up.mid) + '] 动态检查失败：' + String(e.message || e);
        result.errors.push(msg);
        await addLog(env, 'error', msg);
      }
    }
    capHandled(nextMap[up.mid].handled, 40);
  }
  // 数据源汇总：一轮检查只记一条，不再逐 UP 刷屏
  function statJoin(obj) { return Object.keys(obj).map(function (k) { return k + '×' + obj[k]; }).join(' / ') || '无'; }
  await addLog(env, 'info', '数据源统计：视频[' + statJoin(srcStats.video) + ']，动态[' + statJoin(srcStats.dyn) + ']');
  if (srcStats.fallbacks.length) {
    // 降级原因去重后最多记 3 条，完整原因已在各 UP 的检查失败日志里
    var seenReason = {};
    var shown = 0;
    for (var fi = 0; fi < srcStats.fallbacks.length && shown < 3; fi++) {
      var fb = srcStats.fallbacks[fi];
      var rkey = fb.kind + '|' + fb.reason;
      if (seenReason[rkey]) continue;
      seenReason[rkey] = 1;
      await addLog(env, 'warn', '[' + fb.up + '] ' + fb.kind + '数据源降级：' + truncate(fb.reason, 300));
      shown++;
    }
    // API 异常（代理/直连均不可用）→ 企微提醒，1 小时冷却防止每轮轰炸
    var lastApiAlertAt = 0;
    try { lastApiAlertAt = Number(await stateGet(env, 'apiAlertAt', 0)) || 0; } catch (eA) {}
    if (Date.now() - lastApiAlertAt > 60 * 60000 && settings.wecomWebhook) {
      try {
        await statePut(env, 'apiAlertAt', Date.now());
        await sendWeCom(settings.wecomWebhook, 'API异常告警', 'B站数据源监控', '本轮 ' + srcStats.fallbacks.length + ' 个数据源请求失败，代理/直连均不可用，已降级RSS或检查失败。原因示例：' + truncate(srcStats.fallbacks[0].reason, 200), '-', env);
        await addLog(env, 'warn', '已发送企微API异常告警（1小时内不重复）');
      } catch (eA2) {
        await addLog(env, 'error', '企微API异常告警发送失败：' + String(eA2 && eA2.message || eA2));
      }
    }
  }
  if (JSON.stringify(nextMap) !== JSON.stringify(oldMap)) {
    await statePut(env, 'lastSeen', nextMap);
  }
  await addLog(env, 'info', '检查完成：视频 ' + result.videos.length + '，动态 ' + result.dynamics.length + '，错误 ' + result.errors.length);
  await flushKvLogs(env);
  await pruneLogsD1(env);
  return result;
}

async function scheduledCheck(env) {
  const settings = await getSettings(env);
  const lastRaw = await stateGet(env, 'lastRunAt', 0);
  const now = Date.now();
  if (lastRaw && now - Number(lastRaw) < (settings.intervalMinutes || 5) * 60000) return;
  await statePut(env, 'lastRunAt', now);
  await checkAll(env);
}

async function readJson(req) {
  try { return await req.json(); } catch (e) { return null; }
}

async function ensureWebdavFolder(base, folder, auth) {
  try {
    var url = base + '/' + folder;
    var r = await fetch(url, { method: 'MKCOL', headers: { 'Authorization': 'Basic ' + auth, 'User-Agent': UA } });
    return r.status >= 200 && r.status < 300 || r.status === 405 || r.status === 409;
  } catch (e) {
    return false;
  }
}

async function webdavFolderExists(base, folder, auth) {
  try {
    var url = base + '/' + folder;
    var r = await fetch(url, { method: 'PROPFIND', headers: { 'Authorization': 'Basic ' + auth, 'Depth': '0', 'User-Agent': UA } });
    return r.status >= 200 && r.status < 300;
  } catch (e) { return false; }
}


async function parseAndUploadVideo(settings, link, env) {
  var targetPath = '';
  var target = '';
  if (typeof link === 'string') {
    target = String(link || '').trim();
  } else {
    target = String(link && link.url || '').trim();
    targetPath = String(link && link.targetPath || '').trim();
  }
  if (!target) return { ok: false, error: '链接为空' };
  if (!settings.parseApiBase) return { ok: false, error: '未配置解析接口前缀' };
  if (!settings.parseWebdavUrl) return { ok: false, error: '未配置解析下载WebDAV地址' };
  var parseResp = await fetch(settings.parseApiBase + encodeURIComponent(target), { headers: { 'User-Agent': UA, 'Accept': 'application/json' } });
  var parseJson = await parseResp.json().catch(function(){ return null; });
  if (!parseResp.ok || !parseJson || parseJson.code !== 0 || !parseJson.data || !parseJson.data.durl || !parseJson.data.durl.length || !parseJson.data.durl[0].url) {
    return { ok: false, error: '解析失败：' + String((parseJson && parseJson.message) || ('HTTP ' + parseResp.status)) };
  }
  var data = parseJson.data;
  var bvid = data.bvid || extractBvid(target) || 'unknown';
  var title = data.title || bvid;
  var ownerName = data.owner && data.owner.name ? String(data.owner.name) : '';
  var base = String(settings.parseWebdavUrl).replace(/\/+$/, '');
  var auth = base64Encode((settings.parseWebdavUser || '') + ':' + (settings.parseWebdavPass || ''));
  var defaultFolderRaw = settings.parseDefaultFolder ? sanitize(settings.parseDefaultFolder) : '默认';
  var fallbackToDefault = false;
  var folderRaw;
  var folder;
  if (targetPath) {
    folderRaw = targetPath.replace(/^\/+|\/+$/g, '');
    folder = folderRaw.split('/').filter(Boolean).map(function(seg){ return encodeURIComponent(sanitize(seg)); }).join('/');
  } else {
    folderRaw = ownerName ? sanitize(ownerName) : defaultFolderRaw;
    folder = encodeURIComponent(folderRaw);
    if (ownerName && !(await webdavFolderExists(base, folder, auth))) {
      folderRaw = defaultFolderRaw;
      folder = encodeURIComponent(defaultFolderRaw);
      fallbackToDefault = true;
    }
  }
  var filename = encodeURIComponent((fallbackToDefault && ownerName ? sanitize(ownerName) + '_' : '') + sanitize(title) + '_' + bvid + '.mp4');
  var dest = base + '/' + folder + '/' + filename;
  var videoResp = await fetch(data.durl[0].url, { headers: { 'User-Agent': UA, 'Referer': 'https://www.bilibili.com/' }, redirect: 'follow' });
  if (!videoResp.ok) return { ok: false, error: '视频下载失败 HTTP ' + videoResp.status };
  var vType = String(videoResp.headers.get('content-type') || '').toLowerCase();
  if (/json|html|xml|text\/plain/.test(vType)) {
    var vPreview = '';
    try { vPreview = String(await videoResp.text()).slice(0, 200); } catch (eV) {}
    return { ok: false, error: '下载接口未返回视频（Content-Type: ' + vType + '）：' + truncate(vPreview, 150) };
  }
  var uploadResp = null;
  var uploadThrew = '';
  var upState = { sent: 0, tail: null };
  try {
    var countedBody = videoResp.body ? makeCountingUploadStream(videoResp.body, upState, 1024) : videoResp.body;
    uploadResp = await fetch(dest, { method: 'PUT', headers: { 'Authorization': 'Basic ' + auth, 'User-Agent': UA, 'Content-Type': 'application/octet-stream', 'Overwrite': 'T' }, body: countedBody });
  } catch (e) {
    uploadThrew = String(e && e.message || e);
  }
  var expectedSize = Number(videoResp.headers.get('content-length') || 0);
  var uploadOk;
  if (uploadResp) {
    // 与监控流程一致：只要有响应就按成功处理，OpenList 等服务的状态码不可靠。
    uploadOk = true;
  } else {
    var confirm = await confirmWebdavUpload(base, folder, filename, auth, expectedSize, upState);
    uploadOk = confirm.ok || (expectedSize > 0 && upState.sent >= expectedSize - 1024);
  }
  if (!uploadOk) {
    var errText = uploadThrew ? ('WebDAV上传失败（连接中断或上传未完成）：' + uploadThrew) : 'WebDAV上传失败（连接中断或上传未完成）';
    return { ok: false, title: title, bvid: bvid, folder: folderRaw, error: errText };
  }
  await addLog(env, 'info', '解析下载成功：' + title + ' -> ' + folderRaw);
  return { ok: true, title: title, bvid: bvid, folder: folderRaw };
}

async function parseBatchDownload(env, links) {
  var settings = await getSettings(env);
  var results = [];
  for (var i = 0; i < links.length; i++) results.push(await parseAndUploadVideo(settings, links[i], env));
  return results;
}

async function handleApi(request, env) {
  const url = new URL(request.url);
  const path = (url.pathname || '/').replace(/\/+$/, '') || '/';
  const method = request.method.toUpperCase();

  if (method === 'OPTIONS') return json({ ok: true });

  if (path === '/api/settings' && method === 'GET') {
    const settings = await getSettings(env);
    return json({ ok: true, settings: settings });
  }

  if (path === '/api/settings' && method === 'POST') {
    const body = await readJson(request);
    if (!body) return json({ ok: false, error: '无效JSON' }, 400);
    const input = body.settings || body;
    const settings = await saveSettings(env, input);
    return json({ ok: true, settings: settings });
  }

  // 天翼云盘：用设置里的 Cookie 测试登录（强制重新换会话，验证 Cookie 有效性）
  if (path === '/api/test-c189' && method === 'POST') {
    const body = await readJson(request);
    const s = Object.assign({}, await getSettings(env), (body && (body.settings || body)) || {});
    c189Mem.token = null; c189Mem.sessionTs = 0;
    try {
      const t = await c189LoginFromCookie(env, s);
      return json({ ok: true, loginName: t.LoginName || '' });
    } catch (e) {
      return json({ ok: false, error: String(e && e.message || e) });
    }
  }

  // 天翼会话诊断：逐步复现 keepUserSession → accessToken 换会话 → refreshToken，
  // 原样返回每步状态码与响应体，用来判断是「会话真失效」还是「接口抖动被误判」。
  // 浏览器直接访问 /api/c189-session-diag
  if (path === '/api/c189-session-diag') {
    const settings = await getSettings(env);
    const out = { steps: {} };
    try {
      const t = await c189GetToken(env);
      out.input = { mode: c189CookieMode(settings), length: String(settings.c189Cookie || '').length };
      if (!t) { out.error = '本地还没有已保存的天翼会话（从未成功登录过）'; return json(out); }
      out.token = {
        LoginName: t.LoginName || '',
        SessionKey: String(t.SessionKey || '').slice(0, 12) + '…',
        hasSessionSecret: !!t.SessionSecret,
        AccessToken: String(t.AccessToken || '').slice(0, 8) + '…',
        RefreshToken: String(t.RefreshToken || '').slice(0, 8) + '…',
        sessionTsAgoSec: c189Mem.sessionTs ? Math.round((Date.now() - c189Mem.sessionTs) / 1000) : null,
      };
      // A) 保活（原样重试 3 次，不参与判定）
      out.steps.keepUserSession = [];
      for (let i = 1; i <= 3; i++) {
        try {
          const j = await c189ApiSigned(env, settings, 'GET', C189.API_URL + '/keepUserSession.action');
          out.steps.keepUserSession.push({ try: i, ok: true, resp: JSON.stringify(j).slice(0, 200) });
          c189Mem.sessionTs = Date.now();
          break;
        } catch (e) {
          out.steps.keepUserSession.push({ try: i, ok: false, error: String(e && e.message || e).slice(0, 300) });
          await sleepMs(1000);
        }
      }
      // B) accessToken 换会话
      if (t.AccessToken) {
        try {
          const qs = c189Qs(Object.assign(c189Suffix(), { returnType: 'JSON', appId: C189.APP_ID, accessToken: t.AccessToken }));
          const r = await fetch(C189.API_URL + '/getSessionForPC.action?' + qs, { headers: c189AnonHeaders({ 'X-Request-ID': c189Uuid() }) });
          const txt = await r.text();
          out.steps.accessToken = { status: r.status, resp: String(txt).slice(0, 400) };
        } catch (e) { out.steps.accessToken = { error: String(e && e.message || e).slice(0, 200) }; }
      }
      // C) refreshToken
      if (t.RefreshToken) {
        try {
          const r2 = await fetch(C189.AUTH_URL + '/api/oauth2/refreshToken.do', {
            method: 'POST',
            headers: c189AnonHeaders({ 'Content-Type': 'application/x-www-form-urlencoded' }),
            body: c189Qs({ clientId: C189.APP_ID, refreshToken: t.RefreshToken, grantType: 'refresh_token', format: 'json' }),
          });
          const txt2 = await r2.text();
          out.steps.refreshToken = { status: r2.status, resp: String(txt2).slice(0, 400) };
        } catch (e) { out.steps.refreshToken = { error: String(e && e.message || e).slice(0, 200) }; }
      }
      return json(out);
    } catch (e) {
      out.error = String(e && e.message || e);
      return json(out);
    }
  }

  // 天翼云盘上传诊断：真实上传一个 64KB 测试文件到网盘根目录，逐步记录 getMultiUploadUrls
  // 完整响应 / requestHeader / 各 PUT 变体的状态码与响应体，用于排查 BadDigest 等问题。
  // 浏览器直接访问 /api/c189-diag 即可，返回 JSON（成功后网盘根目录会多一个 _diag_upload_*.bin，可手动删除）。
  if (path === '/api/c189-diag') {
    const settings = await getSettings(env);
    const bvidQ = url.searchParams.get('bvid');
    const dirIdQ = url.searchParams.get('dirId') || '-11';
    const nameQ = url.searchParams.get('name') || '';
    const out = { putResults: [] };
    try {
      const t = await c189EnsureSession(env, settings);
      out.session = { loginName: t.LoginName || '' };
      let u8;
      if (bvidQ) {
        // 真实复现模式：与正式上传完全相同的数据路径下载该视频，并做组装自检
        const dlUrl = settings.downloadApi + encodeURIComponent('https://www.bilibili.com/video/' + bvidQ);
        const download = await fetch(dlUrl, { headers: { 'User-Agent': UA, 'X-Bili-Cookie': String(settings.cookie || '') } });
        out.download = {
          status: download.status,
          contentType: download.headers.get('content-type'),
          contentLength: download.headers.get('content-length'),
          xContentLength: download.headers.get('x-content-length'),
        };
        const reader = download.body.getReader();
        const chunks = [];
        let received = 0;
        const md5A = c189Md5Create(); // 分片增量 MD5（读一块算一块）
        while (true) {
          const part = await reader.read();
          if (part.done) break;
          chunks.push(part.value);
          received += part.value.byteLength || part.value.length || 0;
          md5A.update(part.value);
        }
        u8 = new Uint8Array(received);
        let off = 0;
        for (let i = 0; i < chunks.length; i++) { u8.set(chunks[i], off); off += chunks[i].byteLength; }
        const md5Ahex = md5A.hex().toUpperCase(); // 注意：hex() 只能调一次（内部会 finalize）
        const md5B = c189Md5Create().update(u8).hex().toUpperCase(); // 组装后整体 MD5
        out.selfCheck = {
          receivedBytes: received,
          chunkCount: chunks.length,
          md5_perChunkIncremental: md5Ahex,
          md5_assembled: md5B,
          match: md5Ahex === md5B,
          first16BytesHex: Array.from(u8.slice(0, 16)).map(function (b) { return (b < 16 ? '0' : '') + b.toString(16); }).join(' '),
        };
      } else {
        u8 = new Uint8Array(64 * 1024);
        for (let i = 0; i < u8.length; i++) u8[i] = (i * 7 + 13) & 0xFF;
      }
      const fileMd5 = c189Md5Create().update(u8).hex().toUpperCase();
      const smd5 = c189Md5Create().update(u8);
      const partInfo = '1-' + c189RawToBase64(smd5.raw());
      out.fileSize = u8.length;
      out.fileMd5 = fileMd5;
      out.partInfo = partInfo;
      const fileName = nameQ || (bvidQ ? '_diag_real_' + bvidQ : '_diag_upload_' + Date.now()) + '.mp4';
      const init = await c189Api(env, settings, 'GET', C189.UPLOAD_URL + '/person/initMultiUpload', {
        parentFolderId: dirIdQ, fileName: encodeURIComponent(fileName),
        fileSize: String(u8.length), sliceSize: String(10 * 1024 * 1024), lazyCheck: '1',
      });
      out.init = init;
      const uploadFileId = init && init.data && init.data.uploadFileId;
      if (!uploadFileId) throw new Error('initMultiUpload 失败');
      const ur = await c189Api(env, settings, 'GET', C189.UPLOAD_URL + '/person/getMultiUploadUrls', {
        uploadFileId: uploadFileId, partInfo: partInfo,
      });
      out.getUrls = ur;
      const urlsMap = (ur && ur.uploadUrls) || (ur && ur.data && ur.data.uploadUrls);
      const info = urlsMap && urlsMap['partNumber_1'];
      if (!info) throw new Error('未拿到 partNumber_1，urlsMap=' + JSON.stringify(urlsMap).slice(0, 300));
      const putHeaders = {};
      String(info.requestHeader || '').split('&').forEach(function (kv) {
        const idx = kv.indexOf('=');
        if (idx > 0) putHeaders[kv.slice(0, idx)] = kv.slice(idx + 1);
      });
      out.putHeaders = putHeaders;
      out.requestHeaderRaw = info.requestHeader;
      out.requestHost = (info.requestURL.match(/^https?:\/\/[^\/]+/i) || [''])[0];
      const putBase = info.requestURL.replace(/^http:\/\//i, 'https://');
      const putUrl = putBase + (putBase.indexOf('?') === -1 ? '?' : '&') + c189Qs(c189Suffix());
      const gm = Object.assign({ 'Accept': 'application/json;charset=UTF-8', 'Referer': C189.WEB_URL }, putHeaders);
      const variants = [
        ['v1_GM同款头+suffix', putUrl, gm],
        ['v2_仅requestHeader+suffix', putUrl, putHeaders],
        ['v3_GM同款头+无suffix', putBase, gm],
        ['v4_v1+显式Content-MD5(partInfo摘要)', putUrl, Object.assign({}, gm, { 'Content-MD5': partInfo.slice(2) })],
      ];
      let okVariant = -1;
      for (let vi = 0; vi < variants.length; vi++) {
        try {
          const r = await fetch(variants[vi][1], { method: 'PUT', headers: variants[vi][2], body: u8 });
          let body = '';
          try { body = String(await r.text()).slice(0, 300); } catch (eT) {}
          out.putResults.push({ variant: variants[vi][0], status: r.status, resp: body });
          if ((r.status === 200 || r.status === 201) && okVariant < 0) okVariant = vi;
        } catch (eP) {
          out.putResults.push({ variant: variants[vi][0], error: String(eP && eP.message || eP) });
        }
      }
      if (okVariant >= 0) {
        const cm = await c189Api(env, settings, 'GET', C189.UPLOAD_URL + '/person/commitMultiUploadFile', {
          uploadFileId: uploadFileId, fileMd5: fileMd5, sliceMd5: fileMd5,
          lazyCheck: '1', isLog: '0', opertype: '3',
        });
        out.commit = cm;
        out.result = '成功，变体: ' + variants[okVariant][0];
      } else {
        out.result = '全部变体失败';
      }
    } catch (e) {
      out.error = String(e && e.message || e);
    }
    return json(out);
  }

  // 天翼云盘：列出目录内容（前端目录选择器用）
  if (path === '/api/c189-list' && method === 'POST') {    const body = await readJson(request);
    const s = Object.assign({}, await getSettings(env), (body && (body.settings || body)) || {});
    try {
      const folderId = String((body && body.folderId) || s.c189DirId || '-11').trim() || '-11';
      const r = await c189ListDir(env, s, folderId);
      return json({
        ok: true,
        folderId: folderId,
        folders: r.folders.map(function (f) { return { id: String(f.id), name: String(f.name || '') }; }),
        files: r.files.map(function (f) { return { name: String(f.name || ''), size: Number(f.size) || 0 }; }),
      });
    } catch (e) {
      return json({ ok: false, error: String(e && e.message || e) });
    }
  }

  if (path === '/api/ups' && method === 'POST') {
    const body = await readJson(request);
    if (!body) return json({ ok: false, error: '无效JSON' }, 400);
    const mid = parseMid(body.mid || body.uid || body.url || '');
    if (!mid) return json({ ok: false, error: '无法识别UP主ID/空间链接' }, 400);
    const settings = await getSettings(env);
    if (settings.ups.some(function (u) { return u.mid === mid; })) {
      return json({ ok: false, error: '该UP主已存在' }, 400);
    }
    const id = (globalThis.crypto && crypto.randomUUID) ? crypto.randomUUID() : (Date.now().toString(36) + Math.random().toString(36).slice(2));
    const up = {
      id: id,
      mid: mid,
      name: (await fetchUpName(mid, settings.cookie, settings.rsshubBase, env)) || mid,
      monitorVideo: true,
      monitorDynamic: true,
      notify: true,
      download: true
    };
    settings.ups.push(up);
    await saveSettings(env, settings);
    return json({ ok: true, up: up });
  }

  if (path === '/api/ups/update' && method === 'POST') {
    const body = await readJson(request);
    if (!body || !body.id) return json({ ok: false, error: '缺少id' }, 400);
    const settings = await getSettings(env);
    const idx = settings.ups.findIndex(function (u) { return u.id === body.id; });
    if (idx < 0) return json({ ok: false, error: '未找到UP主' }, 404);
    const patch = body.patch || {};
    ['name', 'monitorVideo', 'monitorDynamic', 'notify', 'download'].forEach(function (k) {
      if (patch[k] !== undefined) settings.ups[idx][k] = patch[k];
    });
    await saveSettings(env, settings);
    return json({ ok: true, up: settings.ups[idx] });
  }

  if (path === '/api/ups/delete' && method === 'POST') {
    const body = await readJson(request);
    if (!body || (!body.id && !body.mid)) return json({ ok: false, error: '缺少id或mid' }, 400);
    const settings = await getSettings(env);
    settings.ups = settings.ups.filter(function (u) {
      if (body.id) return u.id !== body.id;
      return u.mid !== String(body.mid);
    });
    await saveSettings(env, settings);
    return json({ ok: true });
  }

  if (path === '/api/logs/clear' && method === 'POST') {
    const settings = await getSettings(env);
    if (env.BILI_MONITOR_D1) {
      try {
        await clearLogsFromD1(env);
        return json({ ok: true });
      } catch (e) {
        return json({ ok: false, error: String(e && e.message || e) }, 500);
      }
    }
  if (settings.logWebdavUrl) {
      try {
        await saveLogsToWebdav(settings, []);
        return json({ ok: true });
      } catch (e) {
        return json({ ok: false, error: String(e && e.message || e) }, 500);
      }
    }
    await env.BILI_MONITOR_KV.delete('logs');
    return json({ ok: true });
  }

  if (path === '/api/download-success' && method === 'GET') {
    if (env.BILI_MONITOR_D1) {
      try {
        var successRecords = await getDownloadSuccessD1(env);
        return json({ ok: true, records: successRecords });
      } catch (e) {
        return json({ ok: false, error: String(e && e.message || e) }, 500);
      }
    }
    return json({ ok: true, records: [] });
  }
  if (path === '/api/debug' && method === 'GET') {
    try {
      var debugData = await debugInfo(env);
      return json({ ok: true, debug: debugData });
    } catch (e) {
      return json({ ok: false, error: String(e && e.message || e) }, 500);
    }
  }

if (path === '/api/overview' && method === 'GET') {
    var overviewData = await overview(env);
    return json({ ok: true, latest: overviewData.latest });
  }

if (path === '/api/ups/clear-video' && method === 'POST') {
    const body = await readJson(request);
    if (!body || (!body.id && !body.mid)) return json({ ok: false, error: '缺少id或mid' }, 400);
    const settings = await getSettings(env);
    let mid = body.mid;
    if (!mid) {
      const up = settings.ups.find(function(u){ return u.id === body.id; });
      if (!up) return json({ ok: false, error: '未找到UP主' }, 404);
      mid = up.mid;
    }
    const last = await stateGet(env, 'lastSeen', {});
    const cur = last[mid] || {};
    cur.video = '';
    cur.videoTitle = '';
    cur.videoHistory = [];
    last[mid] = cur;
    await statePut(env, 'lastSeen', last);
    await addLog(env, 'info', '[' + String(mid) + '] 已清除视频与最新视频信息');
    return json({ ok: true });
  }

  if (path === '/api/ups/manual-download' && method === 'POST') {
    const body = await readJson(request);
    if (!body || (!body.id && !body.mid)) return json({ ok: false, error: '缺少id或mid' }, 400);
    const settings = await getSettings(env);
    let up = null;
    if (body.mid) up = settings.ups.find(function(u){ return u.mid === String(body.mid); });
    if (!up && body.id) up = settings.ups.find(function(u){ return u.id === body.id; });
    if (!up) return json({ ok: false, error: '未找到UP主' }, 404);
    const kind = String(body.kind || 'video').toLowerCase() === 'dynamic' ? 'dynamic' : 'video';
    const last = await stateGet(env, 'lastSeen', {});
    const seen = last[up.mid] || {};
    let bvid = kind === 'dynamic' ? (seen.dynVideo || '') : (seen.video || '');
    let title = kind === 'dynamic' ? (seen.dynVideoTitle || '') : (seen.videoTitle || '');
    // 动态视频：从最新一条动态开始往回找，取第一条带 BV 号的动态
    if (!bvid && kind === 'dynamic') {
      try {
        const dynData = await fetchDynamics(up.mid, settings.cookie, settings.rsshubBase, env, settings, up.name || up.mid);
        const items = (dynData && dynData.data && dynData.data.items) || [];
        for (let i = 0; i < items.length; i++) {
          const info = extractDynamicInfo(items[i]);
          if (info.bvid) { bvid = String(info.bvid); title = info.title || info.text || bvid; break; }
        }
      } catch (e) {
        return json({ ok: false, error: '获取最新动态视频失败：' + String(e.message || e) }, 500);
      }
    }
    if (!bvid && kind === 'video') {
      try {
        const data = await fetchVideos(up.mid, settings.cookie, settings.rsshubBase, env, up.name || up.mid, settings);
        const list = (data && data.data && data.data.list && data.data.list.vlist) || [];
        if (list.length) { bvid = list[0].bvid; title = list[0].title || bvid; }
      } catch (e) {
        return json({ ok: false, error: '获取最新视频失败：' + String(e.message || e) }, 500);
      }
    }
    if (!bvid) return json({ ok: false, error: kind === 'dynamic' ? '未获取到最新动态视频（该UP主动态中暂无带BV号的视频）' : '未获取到最新视频' }, 400);
    try {
      await downloadAndUploadVideo(settings, up, bvid, title || bvid, env, true);
      return json({ ok: true, kind: kind, bvid: bvid, title: title || bvid });
    } catch (e) {
      const msg = (kind === 'dynamic' ? '手动下载动态视频失败：' : '手动下载失败：') + String(e.message || e);
      await addLog(env, 'error', msg);
      return json({ ok: false, error: msg }, 500);
    }
  }

if (path === '/api/download-progress' && method === 'GET') {
    var p = await readDlProgress(env);
    return json({ ok: true, progress: p });
  }

  if (path === '/api/logs' && method === 'GET') {
    const settings = await getSettings(env);
    const date = url.searchParams.get('date') || '';
    if (env.BILI_MONITOR_D1) {
      try {
        const d1Result = await getLogsFromD1(env, date);
        return json({ ok: true, logs: d1Result.logs, dates: d1Result.dates, source: 'd1' });
      } catch (e) {}
    }
  if (settings.logWebdavUrl) {
      try {
        const logs = await getLogsFromWebdav(settings);
        return json({ ok: true, logs: logs, dates: getLogDates(logs), source: 'webdav' });
      } catch (e) {
        return json({ ok: false, error: String(e && e.message || e), source: 'webdav' }, 500);
      }
    }
    var kvLogs = await kvGet(env, 'logs', []);
    return json({ ok: true, logs: kvLogs, dates: getLogDates(kvLogs), source: 'kv' });
  }

if (path === '/api/check' && method === 'POST') {
    try {
      const result = await checkAll(env);
      return json({ ok: true, result: result });
    } catch (e) {
      const msg = '手动检查失败：' + String(e && e.message || e);
      try { await addLog(env, 'error', msg); } catch (_) {}
      return json({ ok: false, error: msg }, 500);
    }
  }

  if (path === '/api/test-wecom' && method === 'POST') {
    const settings = await getSettings(env);
    if (!settings.wecomWebhook) return json({ ok: false, error: '未配置企业微信Webhook' }, 400);
    try {
      // rich=1 时发一条图文卡片（与真实更新通知同一条通道），用来验证封面/标题/跳转是否正常
      var tbody = await readJson(request).catch(function () { return null; });
      if (tbody && tbody.rich) {
        var richDetail = await notifyRich(settings.wecomWebhook, {
          kind: '测试卡片',
          author: 'B站监控',
          title: '这是一条图文卡片测试，点开可跳转 B站',
          text: '能看到封面和标题就说明卡片通道正常',
          url: 'https://www.bilibili.com/',
          pic: tbody.pic || ''
        }, env);
        await addLog(env, 'info', '企微图文卡片测试成功：' + JSON.stringify(richDetail || ''));
        return json({ ok: true, rich: true, detail: richDetail || null });
      }
      const detail = await sendWeCom(settings.wecomWebhook, '测试消息', 'B站监控', '这是一条测试通知', 'https://www.bilibili.com/', env);
      await addLog(env, 'info', '企微测试成功：' + JSON.stringify(detail || ''));
      return json({ ok: true, detail: detail || null });
    } catch (e) {
      const msg = String(e.message || e);
      await addLog(env, 'error', '企微测试失败：' + msg);
      return json({ ok: false, error: msg }, 500);
    }
  }

  if (path === '/api/test-webdav' && method === 'POST') {
    const settings = await getSettings(env);
    if (!settings.webdavUrl) return json({ ok: false, error: '未配置WebDAV地址' }, 400);
    try {
      const base = String(settings.webdavUrl).replace(/\/+$/, '');
      const auth = base64Encode((settings.webdavUser || '') + ':' + (settings.webdavPass || ''));
      const resp = await fetch(base, { method: 'PROPFIND', headers: { 'Authorization': 'Basic ' + auth, 'Depth': '0' } });
      if (resp.status < 200 || resp.status >= 300) throw new Error('HTTP ' + resp.status);
      return json({ ok: true });
    } catch (e) {
      return json({ ok: false, error: String(e.message || e) }, 500);
    }
  }

  if (path === '/api/parse-batch' && method === 'POST') {
    const body = await readJson(request);
    if (!body || !Array.isArray(body.links)) return json({ ok: false, error: '无效JSON或缺少links' }, 400);
    // 前端会传 [{url, targetPath}] 对象；这里必须保留对象，否则 String(x) 会变成 "[object Object]" 导致解析失败。
    var links = body.links.map(function (x) {
      if (x && typeof x === 'object') {
        return { url: String(x.url || '').trim(), targetPath: String(x.targetPath || '').trim() };
      }
      return String(x || '').trim();
    }).filter(function (x) { return typeof x === 'string' ? x : x.url; });
    if (!links.length) return json({ ok: false, error: '请输入至少一个视频链接' }, 400);
    try {
      var results = await parseBatchDownload(env, links);
      var okCount = results.filter(function (r) { return r.ok; }).length;
      return json({ ok: true, results: results, okCount: okCount });
    } catch (e) {
      return json({ ok: false, error: String(e && e.message || e) }, 500);
    }
  }

  return json({ ok: false, error: 'Not found' }, 404);
}

const UI_HTML = "<!doctype html>\n<html lang=\"zh-CN\">\n<head>\n<meta charset=\"utf-8\">\n<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n<title>B站UP主监控</title>\n<style>*{box-sizing:border-box}\nbody{margin:0;font-family:'Segoe UI',system-ui,-apple-system,BlinkMacSystemFont,Roboto,'Microsoft YaHei',sans-serif;background:linear-gradient(135deg,#f2f6ff 0%,#f8fafd 42%,#eef3fb 100%);color:#1b2432;min-height:100vh}\nheader{background:linear-gradient(135deg,#141b2b 0%,#1f2a44 52%,#2f6fed 100%);color:#fff;padding:20px 28px;box-shadow:0 10px 26px rgba(18,25,45,.22)}\n.header-inner{max-width:1180px;margin:0 auto;display:flex;align-items:flex-end;justify-content:space-between;gap:14px;flex-wrap:wrap}\n.header-inner h1{margin:0;font-size:24px;letter-spacing:.3px;display:flex;align-items:center;gap:8px}\n.header-inner .sub{margin:5px 0 0;color:#c9d4ea;font-size:13px}\n.header-inner .ver{margin-left:8px;font-size:11px;font-weight:600;background:rgba(255,255,255,.16);padding:3px 9px;border-radius:999px}\n.tabs{max-width:1180px;margin:14px auto 0;display:flex;gap:10px}\n.tab{background:rgba(255,255,255,.10);border:1px solid rgba(255,255,255,.20);color:#eaf0fc;padding:9px 20px;border-radius:999px;font-size:14px;cursor:pointer;transition:background .18s,color .18s,transform .18s}\n.tab:hover{background:rgba(255,255,255,.20);transform:translateY(-1px)}\n.tab.active{background:#fff;color:#1e2a46;font-weight:700;box-shadow:0 8px 18px rgba(17,25,45,.16)}\n.wrap{max-width:1180px;margin:0 auto;padding:24px 22px 40px}\n.page{display:none}\n.page.active{display:block;animation:fadeIn .25s ease}\n@keyframes fadeIn{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:translateY(0)}}\n.card{background:#fff;border:1px solid #e4eaf3;border-radius:18px;padding:22px;margin-bottom:18px;box-shadow:0 12px 32px rgba(25,38,72,.07);transition:border-color .18s,box-shadow .18s}\n.card:hover{border-color:#d5deed;box-shadow:0 16px 38px rgba(25,38,72,.10)}\n.card h2{margin:0 0 16px;font-size:18px;color:#172033;display:flex;align-items:center;gap:9px}\n.card h2::before{content:'';width:4px;height:18px;border-radius:999px;background:linear-gradient(180deg,#2f6fed,#58a0ff)}\nlabel{display:block;font-size:12px;color:#66728c;font-weight:600;margin:0 0 6px;letter-spacing:.2px}\ninput,textarea{width:100%;background:#fbfcff;border:1px solid #dce3ef;border-radius:11px;padding:10px 12px;font-size:14px;font-family:inherit;color:#20293a;transition:border-color .15s,box-shadow .15s,background .15s}\ntextarea{resize:vertical;min-height:76px;line-height:1.5}\ninput:focus,textarea:focus{outline:none;border-color:#2f6fed;background:#fff;box-shadow:0 0 0 3px rgba(47,111,237,.13)}\n.row{display:grid;grid-template-columns:1fr 1fr;gap:14px;margin-bottom:12px}\n.check{display:flex;align-items:center;gap:8px;font-size:14px;color:#33415c;margin:10px 0}\n.check input{width:auto}\nbutton{background:linear-gradient(135deg,#2f6fed,#3478f5);color:#fff;border:0;border-radius:11px;padding:10px 17px;font-size:13px;font-weight:600;cursor:pointer;margin-top:10px;margin-right:6px;box-shadow:0 6px 15px rgba(47,111,237,.20);transition:transform .15s,box-shadow .15s,background .15s}\nbutton:hover{box-shadow:0 8px 18px rgba(47,111,237,.28);transform:translateY(-1px)}\nbutton.gray{background:#eef2f8;color:#3b475e;box-shadow:none}\nbutton.gray:hover{background:#e2e8f2}\nbutton:disabled{opacity:.55;cursor:not-allowed;transform:none}\ntable{width:100%;border-collapse:collapse;font-size:13px;border-radius:12px;overflow:hidden;box-shadow:0 1px 3px rgba(22,31,56,.05)}\nth,td{padding:10px 9px;border-bottom:1px solid #edf1f7;text-align:left;vertical-align:middle}\nth{background:#f6f8fc;color:#53617b;font-weight:700;letter-spacing:.2px}\ntr:hover td{background:#fafcff}\n.log{max-height:380px;overflow:auto;background:#121720;color:#d9dfea;border:1px solid #2b3446;border-radius:12px;padding:13px;font:12px/1.6 Consolas,Menlo,monospace}\n.log div{padding:4px 0;border-bottom:1px solid #272f3e}\n.log .info{color:#8db7ff}\n.log .error{color:#ff8a8a}\n.toast{position:fixed;right:20px;bottom:20px;background:#1d2637;color:#fff;padding:11px 16px;border-radius:12px;box-shadow:0 12px 28px rgba(14,20,35,.22);opacity:0;transform:translateY(8px);transition:opacity .2s,transform .2s;pointer-events:none;z-index:999}\n.toast.show{opacity:1;transform:translateY(0)}\n.parse-result{min-height:64px;max-height:340px;overflow:auto;background:#f8fafd;border:1px solid #e2e8f2;border-radius:12px;padding:12px;font:12px/1.6 Consolas,Menlo,monospace;white-space:pre-wrap;margin-top:14px}\n.muted{color:#8792a8;font-size:12px;margin:8px 0 0}\n@media (max-width:720px){.row{grid-template-columns:1fr}.header-inner{align-items:flex-start}.tabs{flex-wrap:wrap}}</style>\n</head>\n<body>\n<header><div class=\"header-inner\"><h1>📡 B站UP主监控 <span class=\"ver\">v1.2</span></h1><p class=\"sub\">UP主更新监控 · 视频解析下载</p></div><nav class=\"tabs\"><button class=\"tab active\" id=\"tab-monitor\" onclick=\"switchPage('monitor')\">监控</button><button class=\"tab\" id=\"tab-parser\" onclick=\"switchPage('parser')\">视频解析下载</button></nav></header>\n<div class=\"wrap page active\" id=\"page-monitor\">\n<div class=\"card\"><h2>全局设置</h2>\n<label>B站 Cookie（建议粘贴含 SESSDATA 的完整Cookie）</label>\n<textarea id=\"cookie\"></textarea>\n<div class=\"row\"><div><label>企业微信 Webhook</label><input id=\"wecomWebhook\" placeholder=\"https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=...\"></div><div><label>下载接口前缀</label><input id=\"downloadApi\"></div></div>\n<div class=\"row\"><div><label>RSSHub 实例地址</label><textarea id=\"rsshubBase\" placeholder=\"每行一个地址，例如 https://rsshub.liumingye.cn\"></textarea></div><div></div></div>\n<div class=\"row\"><div><label>WebDAV 地址</label><input id=\"webdavUrl\" placeholder=\"https://dav.example.com/dav/\"></div><div><label>检查间隔（分钟）</label><input id=\"intervalMinutes\" type=\"number\" min=\"1\"></div></div>\n<div class=\"row\"><div><label>下载大小上限（MB，0=不限制）</label><input id=\"maxDownloadMB\" type=\"number\" min=\"0\"></div><div><label>单视频耗时上限（分钟）</label><input id=\"maxStreamMinutes\" type=\"number\" min=\"1\"></div></div>\n<div class=\"row\"><div><label>动态数据源</label><select id=\"dynamicSource\"><option value=\"direct\">直连API优先（默认，延迟低）</option><option value=\"rss\">RSSHub优先（旧方式）</option></select></div><div></div></div>\n<div class=\"row\"><div><label>API代理地址（B站API走此代理，留空=直连）</label><input id=\"apiProxyBase\" placeholder=\"https://bili.zjf.us.ci\"></div><div></div></div>\n<div class=\"row\"><div><label>WebDAV 用户名</label><input id=\"webdavUser\"></div><div><label>WebDAV 密码</label><input id=\"webdavPass\" type=\"password\"></div></div>\n<div class=\"row\"><div><label>WebDAV 默认子文件夹（无同名UP文件夹时）</label><input id=\"webdavDefaultFolder\" placeholder=\"默认\"><div class=\"muted\">优先上传到 WebDAV 根路径下现成的同名UP主文件夹；不存在时上传到“默认子文件夹/UP主名/”。</div></div><div></div></div>\n<div class=\"row\"><div><label>上传方式</label><select id=\"uploadTarget\"><option value=\"webdav\">WebDAV（默认）</option><option value=\"c189\">天翼云盘直传</option></select></div><div></div></div>\n<div class=\"row\"><div><label>天翼云盘会话（推荐直接粘贴油猴脚本存储的 bdp_c189_token 整段 JSON）</label><textarea id=\"c189Cookie\" placeholder='推荐：{\"SessionKey\":\"...\",\"SessionSecret\":\"...\",...}（Tampermonkey 图标 → B站视频解析下载Pro → 编辑脚本 → 存储 标签页 → 复制 bdp_c189_token 的值）&#10;备用①：登录跳转页的最终网址&#10;备用②：SESSION=...; ... 整串 Cookie'></textarea><div class=\"muted\">会话自动续签（keepUserSession→accessToken→refreshToken）；彻底失效时重新在油猴里扫码登录并复制新的 bdp_c189_token。</div></div><div></div></div>\n<div class=\"row\"><div><label>天翼云盘目标目录 ID</label><input id=\"c189DirId\" placeholder=\"-11（个人云主目录）\"><div class=\"muted\">优先上传到该目录下与UP主同名的子文件夹。免费版单次任务子请求上限 50，10MB 一片，约可传 400MB 视频。</div></div><div><button id=\"c189TestBtn\" class=\"gray\" type=\"button\">测试登录</button> <button id=\"c189OpenLoginBtn\" class=\"gray\" type=\"button\">打开登录页</button> <button id=\"c189PickBtn\" class=\"gray\" type=\"button\">选择目标目录</button><div class=\"muted\" id=\"c189DirLabel\"></div></div></div>\n<div class=\"row\"><div><label>天翼云盘默认目录 ID（无同名UP主文件夹时上传到这里）</label><input id=\"c189FallbackDirId\" placeholder=\"留空 = 上传到目标目录根\"><div class=\"muted\">与UP主同名的子文件夹不存在时的落点；留空则直接传到目标目录根。</div></div><div><button id=\"c189PickFbBtn\" class=\"gray\" type=\"button\">选择默认目录</button><div class=\"muted\" id=\"c189FbDirLabel\"></div></div></div>\n<div class=\"row\"><div><label>日志 WebDAV 文件完整地址</label><input id=\"logWebdavUrl\" placeholder=\"https://your-webdav/logs.json\"></div><div></div></div>\n<div class=\"row\"><div><label>下载成功日志 WebDAV 文件完整地址</label><input id=\"successLogWebdavUrl\" placeholder=\"https://your-webdav/download-success.json\"></div><div></div></div>\n<label class=\"check\"><input id=\"notifyOnFirstRun\" type=\"checkbox\"> 首次运行时也推送已存在的视频/动态</label>\n<button id=\"saveBtn\">保存设置</button> <button id=\"testWecomBtn\" class=\"gray\">测试企微</button> <button id=\"testWebdavBtn\" class=\"gray\">测试WebDAV</button>\n</div>\n<div class=\"card\"><h2>UP主管理</h2>\n<div class=\"row\"><div><label>UID 或空间链接</label><input id=\"newMid\" placeholder=\"例如 946974 或 https://space.bilibili.com/946974\"></div></div>\n<button id=\"addBtn\">添加UP主</button>\n<table style=\"margin-top:14px\"><thead><tr><th>UP主</th><th>UID</th><th>最新视频</th><th>最新动态视频</th><th>视频</th><th>动态</th><th>通知</th><th>下载</th><th></th></tr></thead><tbody id=\"upList\"></tbody></table>\n</div>\n<div class=\"card\"><div style=\"display:flex;justify-content:space-between;align-items:center\"><h2>运行日志</h2><div><button id=\"runBtn\">立即检查</button> <button id=\"refreshLogsBtn\" class=\"gray\">刷新日志</button> <button id=\"clearLogsBtn\" class=\"gray\">清除日志</button> <button id=\"downloadSuccessBtn\" class=\"gray\">下载成功记录</button> <button id=\"debugBtn\" class=\"gray\">调试</button></div></div>\n<div id=\"logs\" class=\"log\">加载中...</div>\n<div id=\"debugBox\" style=\"display:none;white-space:pre-wrap;background:#0d1117;color:#d4d8e0;border-radius:8px;padding:12px;max-height:500px;overflow:auto;font:12px Consolas,Menlo,monospace;margin-top:10px\"></div>\n<div id=\"dlProgress\" style=\"display:none;white-space:pre-wrap;background:#0d1117;color:#8fb8ff;border-radius:8px;padding:10px 12px;font:13px Consolas,Menlo,monospace;margin-top:10px\"></div>\n</div>\n</div>\n<div class=\"wrap page\" id=\"page-parser\">\n<div class=\"card\"><h2>视频解析下载</h2>\n<label>B站视频链接（每行一个）</label>\n<textarea id=\"parseLinks\" placeholder=\"https://www.bilibili.com/video/BV...\"></textarea>\n<label>上传路径（每行一个，可选；留空则自动）</label>\n<textarea id=\"parseTargetPaths\" placeholder=\"例如 天翼/我的视频/视频/哔哩哔哩/UP主名称\"></textarea>\n<div class=\"row\"><div><label>解析接口前缀</label><input id=\"parseApiBase\"></div><div><label>默认文件夹</label><input id=\"parseDefaultFolder\" placeholder=\"默认\"></div></div>\n<div class=\"row\"><div><label>WebDAV 地址</label><input id=\"parseWebdavUrl\"></div><div></div></div>\n<div class=\"row\"><div><label>WebDAV 用户名</label><input id=\"parseWebdavUser\"></div><div><label>WebDAV 密码</label><input id=\"parseWebdavPass\" type=\"password\"></div></div>\n<p class=\"muted\">下载后优先存入对应UP主名称文件夹；不存在则存入默认文件夹。</p>\n<button id=\"saveParseSettingsBtn\" class=\"gray\">保存解析设置</button> <button id=\"parseBtn\">开始解析并下载</button>\n<div id=\"parseResult\" class=\"parse-result\"></div>\n</div>\n</div>\n<div id=\"toast\" class=\"toast\"></div>\n<script>\nvar state={settings:null,latest:{}};\nfunction $(id){return document.getElementById(id);}\nfunction on(id,evt,fn){var el=$(id);if(el){el.addEventListener(evt,fn);}}\nfunction toast(msg){var el=$(\"toast\");el.textContent=msg;el.className=\"toast show\";setTimeout(function(){el.className=\"toast\";},2200);}\nfunction api(path,opts){opts=opts||{};opts.headers=Object.assign({\"Content-Type\":\"application/json\"},opts.headers||{});return fetch(path,opts).then(function(r){return r.json();});}\nfunction collectSettings(){\n  function val(id, def){var el=document.getElementById(id); return el ? el.value : (def==null?'':def);}\n  function checked(id){var el=document.getElementById(id); return el ? !!el.checked : false;}\n  return {\n    cookie: val('cookie'),\n    wecomWebhook: val('wecomWebhook'),\n    downloadApi: val('downloadApi','https://bili.kedaya.gq/api/download?url='),\n    rsshubBase: val('rsshubBase','https://rsshub.liumingye.cn'),\n    webdavUrl: val('webdavUrl'),\n    webdavUser: val('webdavUser'),\n    webdavPass: val('webdavPass'),\n    webdavDefaultFolder: val('webdavDefaultFolder','默认'),\n    logWebdavUrl: val('logWebdavUrl'),\n    successLogWebdavUrl: val('successLogWebdavUrl'),\n    uploadTarget: val('uploadTarget','webdav'),\n    c189Cookie: val('c189Cookie'),\n    c189DirId: val('c189DirId','-11'),\n    c189DirPath: val('c189DirPath',''),\n    c189FallbackDirId: val('c189FallbackDirId',''),\n    c189FallbackDirPath: val('c189FallbackDirPath',''),\n    intervalMinutes: Number(val('intervalMinutes','5'))||5,\n    maxDownloadMB: Number(val('maxDownloadMB','50'))||0,\n    maxStreamMinutes: Number(val('maxStreamMinutes','12'))||12,\n    dynamicSource: val('dynamicSource','direct'),\n    apiProxyBase: val('apiProxyBase',''),\n    notifyOnFirstRun: checked('notifyOnFirstRun'),\n    parseApiBase: val('parseApiBase','https://bili.kedaya.gq/api?url='),\n    parseWebdavUrl: val('parseWebdavUrl'),\n    parseWebdavUser: val('parseWebdavUser'),\n    parseWebdavPass: val('parseWebdavPass'),\n    parseDefaultFolder: val('parseDefaultFolder','默认'),\n    ups: state.settings ? state.settings.ups : []\n  };\n}\nfunction fillSettings(s){state.settings=s||{};function setVal(id,val){var el=document.getElementById(id);if(!el){return;}if(el.type==='checkbox'){el.checked=!!val;}else{el.value=(val===null||val===undefined)?'':val;}}setVal('cookie',s.cookie);setVal('wecomWebhook',s.wecomWebhook);setVal('downloadApi',s.downloadApi||'https://bili.kedaya.gq/api/download?url=');setVal('rsshubBase',s.rsshubBase||'https://rsshub.liumingye.cn');setVal('webdavUrl',s.webdavUrl);setVal('webdavUser',s.webdavUser);setVal('webdavPass',s.webdavPass);setVal('webdavDefaultFolder',s.webdavDefaultFolder||'默认');setVal('logWebdavUrl',s.logWebdavUrl);setVal('successLogWebdavUrl',s.successLogWebdavUrl||'');\nsetVal('intervalMinutes',s.intervalMinutes||5);setVal('maxDownloadMB',(s.maxDownloadMB===undefined||s.maxDownloadMB===null)?50:s.maxDownloadMB);setVal('maxStreamMinutes',s.maxStreamMinutes||12);setVal('dynamicSource',s.dynamicSource||'direct');setVal('apiProxyBase',s.apiProxyBase||'');setVal('notifyOnFirstRun',s.notifyOnFirstRun);setVal('parseApiBase',s.parseApiBase||'https://bili.kedaya.gq/api?url=');setVal('parseWebdavUrl',s.parseWebdavUrl);setVal('parseWebdavUser',s.parseWebdavUser);setVal('parseWebdavPass',s.parseWebdavPass);setVal('parseDefaultFolder',s.parseDefaultFolder||'默认');setVal('uploadTarget',s.uploadTarget||'webdav');setVal('c189Cookie',s.c189Cookie);setVal('c189DirId',s.c189DirId||'-11');setVal('c189DirPath',s.c189DirPath||'');setVal('c189FallbackDirId',s.c189FallbackDirId||'');setVal('c189FallbackDirPath',s.c189FallbackDirPath||'');try{var c189lbl=document.getElementById('c189DirLabel');if(c189lbl)c189lbl.textContent=s.c189DirPath?('当前目录：'+s.c189DirPath):'';var c189fblbl=document.getElementById('c189FbDirLabel');if(c189fblbl)c189fblbl.textContent=s.c189FallbackDirPath?('当前目录：'+s.c189FallbackDirPath):'';}catch(e){}try{renderUps();}catch(e){} }\nfunction makeTd(text){var td=document.createElement(\"td\");td.textContent=text;return td;}\nfunction makeCheck(checked,onChange){var td=document.createElement(\"td\");var input=document.createElement(\"input\");input.type=\"checkbox\";input.checked=!!checked;input.addEventListener(\"change\",function(e){onChange(e.target.checked);});td.appendChild(input);return td;}\nfunction updateUpFlag(id,field,val){var patch={};patch[field]=val;api(\"/api/ups/update\",{method:\"POST\",body:JSON.stringify({id:id,patch:patch})}).then(function(j){if(!j||!j.ok){toast(j&&j.error||\"更新失败\");return;}var u=(state.settings.ups||[]).find(function(x){return x.id===id;});if(u){u[field]=val;}renderUps();}).catch(function(){toast(\"更新失败\");});}\nfunction clearUpVideo(id,mid){if(!confirm(\"确认清除该UP主的视频与最新视频信息？\"))return;api(\"/api/ups/clear-video\",{method:\"POST\",body:JSON.stringify({id:id,mid:mid})}).then(function(j){if(j&&j.ok){toast(\"已清除\");loadOverview();}else{toast(j&&j.error||\"清除失败\");}}).catch(function(){toast(\"清除失败\");});}\nfunction manualDownload(id,mid,kind){kind=(kind==='dynamic')?'dynamic':'video';var label=(kind==='dynamic')?'最新动态视频':'最新视频';if(!confirm('手动下载当前UP主的'+label+'？'))return;var box=$(\"dlProgress\");if(box){box.style.display=\"block\";box.textContent=\"准备下载\"+label+\"...\";}var timer=setInterval(function(){api(\"/api/download-progress\").then(function(j){if(j&&j.ok&&j.progress&&box){box.textContent=(j.progress.message||\"\")+(j.progress.percent?\" (\"+j.progress.percent+\"%)\":\"\");}}).catch(function(){});},1000);api(\"/api/ups/manual-download\",{method:\"POST\",body:JSON.stringify({id:id,mid:mid,kind:kind})}).then(function(j){clearInterval(timer);if(j&&j.ok){if(box)box.textContent=\"手动下载成功：\"+(j.title||j.bvid||'');toast(\"手动下载成功\");}else{var em=(j&&j.error)||\"下载失败\";if(box)box.textContent=em;toast(em);}loadLogs();loadOverview();}).catch(function(){clearInterval(timer);if(box)box.textContent=\"下载请求失败\";toast(\"下载请求失败\");loadLogs();});}\nfunction renderUps(){var ups=(state.settings&&state.settings.ups)||[];state.upPage=state.upPage||1;state.upCompact=!!state.upCompact;var perPage=state.upCompact?50:5;var total=Math.max(1,Math.ceil(ups.length/perPage));if(state.upPage>total)state.upPage=total;var start=(state.upPage-1)*perPage;var pageUps=ups.slice(start,start+perPage);var table=$('upList');var compactList=$('upCompactList');var ctrl=$('upControls');if(!compactList){compactList=document.createElement('div');compactList.id='upCompactList';compactList.style.cssText='display:none;margin-top:12px';table.parentNode.insertBefore(compactList,table);}if(!ctrl){ctrl=document.createElement('div');ctrl.id='upControls';ctrl.style.cssText='display:flex;align-items:center;gap:10px;margin:14px 0;flex-wrap:wrap';var prev=document.createElement('button');prev.className='gray';prev.textContent='上一页';prev.style.cssText='margin:0';var infoEl=document.createElement('span');infoEl.id='upPageInfo';infoEl.style.cssText='font-size:13px;color:#66728c';var next=document.createElement('button');next.className='gray';next.textContent='下一页';next.style.cssText='margin:0';var mode=document.createElement('button');mode.id='upCompactBtn';mode.className='gray';mode.style.cssText='margin:0';mode.textContent='缩略模式';prev.addEventListener('click',function(){if(state.upPage>1){state.upPage=state.upPage-1;renderUps();}});next.addEventListener('click',function(){if(state.upPage<total){state.upPage=state.upPage+1;renderUps();}});mode.addEventListener('click',function(){state.upCompact=!state.upCompact;renderUps();});ctrl.appendChild(prev);ctrl.appendChild(infoEl);ctrl.appendChild(next);ctrl.appendChild(mode);table.parentNode.insertBefore(ctrl,table);}var infoEl=$('upPageInfo');var modeBtn=$('upCompactBtn');if(infoEl)infoEl.textContent='第 '+state.upPage+' / '+total+' 页';if(modeBtn)modeBtn.textContent=state.upCompact?'详细模式':'缩略模式';if(!ups.length){ctrl.style.display='none';table.style.display='none';compactList.style.display='none';return;}ctrl.style.display='flex';if(state.upCompact){table.style.display='none';compactList.style.display='grid';compactList.style.gridTemplateColumns='repeat(5,1fr)';compactList.style.gap='10px';compactList.innerHTML='';pageUps.forEach(function(u){var item=document.createElement('div');item.className='up-compact-item';var nameBtn=document.createElement('button');nameBtn.className='up-compact-name';nameBtn.textContent=(u.name||'未命名');nameBtn.addEventListener('click',function(){openUpDetailModal(u,(state.latest&&state.latest[u.mid])||{});});item.appendChild(nameBtn);compactList.appendChild(item);});return;}table.style.display='';compactList.style.display='none';table.innerHTML='';pageUps.forEach(function(u){var tr=document.createElement('tr');tr.appendChild(makeTd(u.name||'未命名'));tr.appendChild(makeTd(u.mid));var info=(state.latest&&state.latest[u.mid])||{};var latestTd=document.createElement('td');if(info.video){var a=document.createElement('a');a.textContent=info.videoTitle||info.video;a.href='https://www.bilibili.com/video/'+encodeURIComponent(info.video);a.target='_blank';a.rel='noopener';latestTd.appendChild(a);}else{latestTd.textContent='暂无';}var dynTd=document.createElement('td');if(info.dynVideo){var da=document.createElement('a');da.textContent=info.dynVideoTitle||info.dynVideo;da.href='https://www.bilibili.com/video/'+encodeURIComponent(info.dynVideo);da.target='_blank';da.rel='noopener';dynTd.appendChild(da);}else{dynTd.textContent='暂无';}tr.appendChild(latestTd);tr.appendChild(dynTd);tr.appendChild(makeCheck(u.monitorVideo!==false,function(v){u.monitorVideo=v;updateUpFlag(u.id,'monitorVideo',v);}));tr.appendChild(makeCheck(u.monitorDynamic!==false,function(v){u.monitorDynamic=v;updateUpFlag(u.id,'monitorDynamic',v);}));tr.appendChild(makeCheck(u.notify!==false,function(v){u.notify=v;updateUpFlag(u.id,'notify',v);}));tr.appendChild(makeCheck(u.download!==false,function(v){u.download=v;updateUpFlag(u.id,'download',v);}));var actTd=document.createElement('td');var manualBtn=document.createElement('button');manualBtn.textContent='下载最新视频';manualBtn.className='gray';manualBtn.style.cssText='margin:0 6px 6px 0;padding:8px 12px';manualBtn.addEventListener('click',function(){manualDownload(u.id,u.mid,'video');});actTd.appendChild(manualBtn);var manualDynBtn=document.createElement('button');manualDynBtn.textContent='下载最新动态';manualDynBtn.className='gray';manualDynBtn.style.cssText='margin:0 6px 6px 0;padding:8px 12px';manualDynBtn.addEventListener('click',function(){manualDownload(u.id,u.mid,'dynamic');});actTd.appendChild(manualDynBtn);var clearBtn=document.createElement('button');clearBtn.textContent='清除视频信息';clearBtn.className='gray';clearBtn.style.cssText='margin:0 6px 0 0;padding:8px 12px';clearBtn.addEventListener('click',function(){clearUpVideo(u.id,u.mid);});actTd.appendChild(clearBtn);var del=document.createElement('button');del.textContent='删除';del.className='gray';del.style.cssText='margin:0';del.addEventListener('click',function(){deleteUp(u.id);});actTd.appendChild(del);tr.appendChild(actTd);table.appendChild(tr);});}function debugNow(){var btn=$(\"debugBtn\");btn.disabled=true;var box=$(\"debugBox\");api(\"/api/debug\").then(function(j){if(!j||!j.ok){box.textContent=\"调试失败：\"+(j&&j.error||\"\");}else{box.textContent=JSON.stringify(j.debug||j,null,2);}box.style.display=\"block\";toast(j&&j.ok?\"调试完成\":\"调试失败\");}).catch(function(){box.textContent=\"调试请求失败\";box.style.display=\"block\";toast(\"调试请求失败\");}).finally(function(){btn.disabled=false;});}\nfunction loadOverview(){api(\"/api/overview\").then(function(j){if(j&&j.ok){state.latest=j.latest||{};renderUps();}}).catch(function(){});}\nfunction loadSettings(){api('/api/settings').then(function(j){if(j&&j.ok){fillSettings(j.settings||{});}else{toast((j&&j.error)||'加载失败');}}).catch(function(e){toast('加载失败：'+(e&&e.message||e));var db=document.getElementById('debugBox');if(db){db.style.display='block';db.textContent='全局设置加载失败：'+(e&&e.message||e);}});}\nfunction saveSettings(){var data=collectSettings();api(\"/api/settings\",{method:\"POST\",body:JSON.stringify(data)}).then(function(j){if(j.ok){toast(\"已保存\");state.settings=j.settings||data;renderUps();}else{toast(j.error||\"保存失败\");}}).catch(function(){toast(\"保存失败\");});}\nfunction addUp(){var mid=$(\"newMid\").value.trim();if(!mid){toast(\"请输入UID或链接\");return;}api(\"/api/ups\",{method:\"POST\",body:JSON.stringify({mid:mid})}).then(function(j){if(j.ok){toast(\"已添加\");$(\"newMid\").value=\"\";loadSettings();}else{toast(j.error||\"添加失败\");}}).catch(function(){toast(\"添加失败\");});}function deleteUp(id){if(!confirm(\"确认删除该UP主？\"))return;api(\"/api/ups/delete\",{method:\"POST\",body:JSON.stringify({id:id})}).then(function(j){if(j.ok){toast(\"已删除\");loadSettings();}else{toast(j.error||\"删除失败\");}}).catch(function(){toast(\"删除失败\");});}\nfunction runNow(){api(\"/api/check\",{method:\"POST\"}).then(function(j){var sk=j&&j.result&&j.result.skipped;toast(sk?\"上一轮检查仍在进行中，已跳过本轮\":(j.ok?\"检查完成\":(j.error||\"检查失败\")));loadLogs();loadOverview();}).catch(function(){toast(\"检查失败\");loadLogs();loadOverview();});}\nfunction testWecom(){var data=collectSettings();api(\"/api/test-wecom\",{method:\"POST\",body:JSON.stringify(data)}).then(function(j){toast(j.ok?\"企微测试成功\":(j.error||\"测试失败\"));loadLogs();}).catch(function(){toast(\"测试失败\");loadLogs();});}\nfunction testWebdav(){var data=collectSettings();api(\"/api/test-webdav\",{method:\"POST\",body:JSON.stringify(data)}).then(function(j){toast(j.ok?\"WebDAV连接成功\":(j.error||\"测试失败\"));}).catch(function(){toast(\"测试失败\");});}\nfunction testC189(){var data=collectSettings();if(!data.c189Cookie){toast(\"请先填写天翼登录网址或 Cookie\");return;}api(\"/api/test-c189\",{method:\"POST\",body:JSON.stringify({settings:data})}).then(function(j){toast(j.ok?(\"天翼登录成功\"+(j.loginName?(\"：\"+j.loginName):\"\")):(j.error||\"登录失败\"));}).catch(function(){toast(\"请求失败\");});}\nfunction c189OpenLogin(){var u=\"https://cloud.189.cn/api/portal/unifyLoginForPC.action?appId=9317140619&clientType=10020&returnURL=\"+encodeURIComponent(\"https://m.cloud.189.cn/zhuanti/2020/loginErrorPc/index.html\")+\"&timeStamp=\"+Date.now();window.open(u,\"_blank\");toast(\"已打开天翼登录跳转页：若未登录请先在该页登录，登录成功后复制浏览器地址栏的最终网址，粘贴到「天翼云盘登录」输入框，再点「测试登录」\");}\nfunction c189PickDir(field){var ids=(field==='c189Fb')?{dir:'c189FallbackDirId',path:'c189FallbackDirPath',lbl:'c189FbDirLabel'}:{dir:'c189DirId',path:'c189DirPath',lbl:'c189DirLabel'};var data=collectSettings();if(!data.c189Cookie){toast(\"请先填写天翼会话信息（bdp_c189_token）\");return;}var cur={id:((document.getElementById(ids.dir)||{}).value||\"-11\"),path:((document.getElementById(ids.path)||{}).value||\"\")};var old=document.getElementById(\"c189PickModal\");if(old)old.remove();var overlay=document.createElement(\"div\");overlay.id=\"c189PickModal\";overlay.style.cssText=\"position:fixed;inset:0;background:rgba(0,0,0,.45);z-index:9999;display:flex;align-items:center;justify-content:center\";var box=document.createElement(\"div\");box.style.cssText=\"background:#fff;border-radius:10px;padding:16px;width:380px;max-height:70vh;overflow:auto;color:#1b2432\";box.innerHTML=\"<div style='font-weight:700;margin-bottom:8px'>选择天翼云盘目录</div><div id='c189PickPath' style='font-size:12px;color:#66728c;margin-bottom:8px'></div><div id='c189PickList' style='min-height:60px;max-height:300px;overflow:auto'></div><div style='margin-top:10px;text-align:right'><button id='c189PickOk' style='margin-right:8px'>选此目录</button><button id='c189PickClose' class='gray'>关闭</button></div>\";overlay.appendChild(box);document.body.appendChild(overlay);function gid(id){return document.getElementById(id);}function closePick(){overlay.remove();}gid(\"c189PickClose\").addEventListener(\"click\",closePick);overlay.addEventListener(\"click\",function(e){if(e.target===overlay)closePick();});gid(\"c189PickOk\").addEventListener(\"click\",function(){var dirInput=document.getElementById(ids.dir),pathInput=document.getElementById(ids.path);if(dirInput)dirInput.value=cur.id;if(pathInput)pathInput.value=cur.path;var lbl=document.getElementById(ids.lbl);if(lbl)lbl.textContent=cur.path?(\"当前目录：\"+cur.path):\"\";toast(\"已选择目录：\"+(cur.path||\"根目录\")+\" (ID:\"+cur.id+\")\");closePick();});function renderPick(){gid(\"c189PickPath\").textContent=\"当前：\"+(cur.path||\"根目录\")+\" (ID:\"+cur.id+\")\";var list=gid(\"c189PickList\");list.textContent=\"加载中...\";api(\"/api/c189-list\",{method:\"POST\",body:JSON.stringify({settings:data,folderId:cur.id})}).then(function(j){list.innerHTML=\"\";if(!j||!j.ok){list.textContent=(j&&j.error)||\"加载失败\";return;}var folders=j.folders||[];if(!folders.length){list.innerHTML=\"<div class='muted'>无子文件夹</div>\";return;}folders.forEach(function(f){var item=document.createElement(\"div\");item.style.cssText=\"padding:7px 8px;border-bottom:1px solid #eee;cursor:pointer\";item.textContent=\"📁 \"+f.name;item.addEventListener(\"click\",function(){cur={id:f.id,path:(cur.path?cur.path+\"/\"+f.name:f.name)};renderPick();});list.appendChild(item);});}).catch(function(){list.textContent=\"请求失败\";});}renderPick();}\nfunction clearLogs(){if(!confirm(\"确认清除所有运行日志？\"))return;api(\"/api/logs/clear\",{method:\"POST\"}).then(function(j){if(j.ok){toast(\"日志已清除\");loadLogs();}else{toast(j.error||\"清除失败\");}}).catch(function(){toast(\"清除失败\");});}\nfunction loadLogs(date){var box=$('logs');if(!box)return;var sel=$('logDateSelect');if(!sel){var wrap=document.createElement('div');wrap.style.margin='10px 0';var lab=document.createElement('label');lab.textContent='日志日期';var s=document.createElement('select');s.id='logDateSelect';s.style.marginLeft='8px';wrap.appendChild(lab);wrap.appendChild(s);box.parentNode.insertBefore(wrap,box);s.addEventListener('change',function(){loadLogs(s.value);});sel=s;}var qs=date?('?date='+encodeURIComponent(date)):'';api('/api/logs'+qs).then(function(j){box.innerHTML='';sel.innerHTML='';if(!j||!j.ok){box.textContent='加载失败';return;}var logs=j.logs||[];var dates=j.dates||[];if(!dates.length){var seen={};logs.forEach(function(l){var d=new Date(l.t+8*3600000).toISOString().slice(0,10);if(!seen[d]){seen[d]=1;dates.push(d);}});dates.sort().reverse();}var activeDate=date||dates[0]||'';dates.forEach(function(d){var o=document.createElement('option');o.value=d;o.textContent=d;if(d===activeDate)o.selected=true;sel.appendChild(o);});var filtered=activeDate?logs.filter(function(l){return new Date(l.t+8*3600000).toISOString().slice(0,10)===activeDate;}):logs;if(!filtered.length){box.textContent='暂无日志';return;}filtered.forEach(function(l){var div=document.createElement('div');div.className=l.level||'info';var t=new Date(l.t).toLocaleString('zh-CN',{hour12:false});div.textContent='['+t+'] '+l.msg;box.appendChild(div);});}).catch(function(){box.textContent='加载失败';});}on(\"saveBtn\",\"click\",saveSettings);\non(\"addBtn\",\"click\",addUp);\non(\"runBtn\",\"click\",runNow);\non(\"refreshLogsBtn\",\"click\",function(){loadLogs();});\non(\"clearLogsBtn\",\"click\",clearLogs);\non(\"debugBtn\",\"click\",debugNow);\non(\"testWecomBtn\",\"click\",testWecom);\non(\"testWebdavBtn\",\"click\",testWebdav);\non(\"c189TestBtn\",\"click\",testC189);\non(\"c189OpenLoginBtn\",\"click\",c189OpenLogin);\non(\"c189PickBtn\",\"click\",function(){c189PickDir('c189');});\non(\"c189PickFbBtn\",\"click\",function(){c189PickDir('c189Fb');});\nfunction switchPage(name){var tabs=document.querySelectorAll(\".tab\");tabs.forEach(function(t){t.classList.toggle(\"active\",t.id===\"tab-\"+name);});var pages=document.querySelectorAll(\".page\");pages.forEach(function(p){p.classList.toggle(\"active\",p.id===\"page-\"+name);});}\nfunction parseBatch(){var box=$('parseResult');var linksEl=$('parseLinks');var pathsEl=$('parseTargetPaths');var btn=$('parseBtn');if(!box||!linksEl||!pathsEl||!btn){toast('页面未就绪，请刷新后再试');return;}box.textContent='开始解析...';var links=linksEl.value.split(String.fromCharCode(10)).map(function(x){return x.trim();}).filter(Boolean);var paths=pathsEl.value.split(String.fromCharCode(10)).map(function(x){return x.trim();});if(!links.length){box.textContent='请至少输入一个视频链接';return;}var payload=links.map(function(url,i){return {url:url,targetPath:paths[i]||''};});btn.disabled=true;api('/api/parse-batch',{method:'POST',body:JSON.stringify({links:payload})}).then(function(j){if(!j||!j.ok){box.textContent=j&&j.error||'请求失败';return;}var lines=j.results.map(function(r){return (r.ok?'✅ ':'❌ ')+r.title+' | '+r.bvid+' | '+(r.folder||'')+(r.ok?'':(' | '+r.error));});box.textContent=lines.join(String.fromCharCode(10));toast(j.okCount+'/'+j.results.length+' 成功');}).catch(function(){box.textContent='请求失败';toast('请求失败');}).finally(function(){btn.disabled=false;});}\non(\"saveParseSettingsBtn\",\"click\",saveSettings);\non(\"parseBtn\",\"click\",parseBatch);\nfunction loadDownloadSuccess(){api('/api/download-success').then(function(j){var m=document.createElement('div');m.id='downloadSuccessModal';m.style.cssText='position:fixed;inset:0;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;z-index:999';var b=document.createElement('div');b.style.cssText='background:#fff;border-radius:12px;width:min(980px,92vw);max-height:82vh;overflow:auto;padding:18px';var h=document.createElement('div');h.style.cssText='display:flex;justify-content:space-between;align-items:center;margin-bottom:12px';var t=document.createElement('h3');t.textContent='下载成功记录';var c=document.createElement('button');c.className='gray';c.textContent='关闭';c.onclick=function(){m.remove();};h.appendChild(t);h.appendChild(c);b.appendChild(h);var tb=document.createElement('table');tb.style.width='100%';var tr=document.createElement('tr');['时间','UP主','BV号','标题','视频链接','WebDAV路径'].forEach(function(x){var th=document.createElement('th');th.textContent=x;tr.appendChild(th);});tb.appendChild(tr);var body=document.createElement('tbody');tb.appendChild(body);if(!j||!j.ok){var row=document.createElement('tr');var td=document.createElement('td');td.colSpan=6;td.textContent=(j&&j.error)||'加载失败';row.appendChild(td);body.appendChild(row);}else{var rs=j.records||[];if(!rs.length){var row=document.createElement('tr');var td=document.createElement('td');td.colSpan=6;td.textContent='暂无记录';row.appendChild(td);body.appendChild(row);}else{rs.forEach(function(r){var row=document.createElement('tr');[new Date(r.t).toLocaleString('zh-CN',{hour12:false}),r.upName,r.bvid,r.title,r.videoUrl,r.webdavPath].forEach(function(v){var td=document.createElement('td');td.textContent=v||'';td.style.cssText='vertical-align:top;word-break:break-all';row.appendChild(td);});body.appendChild(row);});}}b.appendChild(tb);m.appendChild(b);document.body.appendChild(m);}).catch(function(){toast('加载下载成功记录失败');});}\non('downloadSuccessBtn','click',loadDownloadSuccess);\nfunction openUpDetailModal(u,info){var old=document.getElementById('upModal');if(old)old.remove();var style=document.getElementById('upModalStyle');if(!style){style=document.createElement('style');style.id='upModalStyle';style.textContent='.up-modal-root{position:fixed;inset:0;z-index:1000;display:flex;align-items:center;justify-content:center;padding:20px}.up-modal-backdrop{position:absolute;inset:0;background:rgba(15,23,42,.45);backdrop-filter:blur(4px);opacity:0;transition:opacity .25s ease}.up-modal-card{position:relative;width:min(520px,100%);max-height:82vh;overflow:auto;background:#fff;border:1px solid #e4eaf3;border-radius:18px;box-shadow:0 24px 60px rgba(10,18,38,.28);padding:20px;opacity:0;transform:translateY(16px) scale(.97);transition:opacity .3s ease,transform .3s cubic-bezier(.16,1,.3,1)}.up-modal-root.open .up-modal-backdrop{opacity:1}.up-modal-root.open .up-modal-card{opacity:1;transform:none}.up-modal-close{position:absolute;top:14px;right:14px;width:32px;height:32px;border-radius:10px;background:#eef2f8;color:#3b475e;border:0;cursor:pointer;font-size:18px;line-height:1;box-shadow:none;margin:0}.up-modal-title{font-size:18px;font-weight:700;color:#172033;margin:0 40px 16px 0}.up-modal-row{font-size:13px;color:#33415c;margin:10px 0}.up-modal-check{display:inline-flex;align-items:center;gap:6px;font-size:13px;color:#33415c;margin-right:14px}.up-modal-actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:16px}';document.head.appendChild(style);}var root=document.createElement('div');root.className='up-modal-root';root.id='upModal';var back=document.createElement('div');back.className='up-modal-backdrop';var card=document.createElement('div');card.className='up-modal-card';var close=document.createElement('button');close.className='up-modal-close';close.type='button';close.textContent='×';close.addEventListener('click',function(){root.classList.remove('open');setTimeout(function(){root.remove();},260);});var title=document.createElement('div');title.className='up-modal-title';title.textContent=(u.name||'未命名')+' · '+u.mid;card.appendChild(close);card.appendChild(title);function mkLink(label,bvid){var d=document.createElement('div');d.className='up-modal-row';if(bvid){var a=document.createElement('a');a.textContent=label||bvid;a.href='https://www.bilibili.com/video/'+encodeURIComponent(bvid);a.target='_blank';a.rel='noopener';d.appendChild(a);}else{d.textContent=label||'暂无';}return d;}card.appendChild(mkLink('最新视频：'+(info.videoTitle||info.video),info.video));card.appendChild(mkLink('最新动态视频：'+(info.dynVideoTitle||info.dynVideo),info.dynVideo));var checks=document.createElement('div');checks.style.cssText='margin:14px 0';function mkCheck(lab,val,fn){var l=document.createElement('label');l.className='up-modal-check';var inp=document.createElement('input');inp.type='checkbox';inp.checked=!!val;inp.addEventListener('change',function(e){fn(e.target.checked);});l.appendChild(inp);l.appendChild(document.createTextNode(lab));return l;}checks.appendChild(mkCheck('视频',u.monitorVideo!==false,function(v){u.monitorVideo=v;updateUpFlag(u.id,'monitorVideo',v);}));checks.appendChild(mkCheck('动态',u.monitorDynamic!==false,function(v){u.monitorDynamic=v;updateUpFlag(u.id,'monitorDynamic',v);}));checks.appendChild(mkCheck('通知',u.notify!==false,function(v){u.notify=v;updateUpFlag(u.id,'notify',v);}));checks.appendChild(mkCheck('下载',u.download!==false,function(v){u.download=v;updateUpFlag(u.id,'download',v);}));card.appendChild(checks);var acts=document.createElement('div');acts.className='up-modal-actions';function mkBtn(txt,fn){var b=document.createElement('button');b.className='gray';b.textContent=txt;b.style.cssText='margin:0;padding:8px 12px';b.addEventListener('click',fn);return b;}acts.appendChild(mkBtn('下载最新视频',function(){manualDownload(u.id,u.mid,'video');}));acts.appendChild(mkBtn('下载最新动态',function(){manualDownload(u.id,u.mid,'dynamic');}));acts.appendChild(mkBtn('清除视频信息',function(){clearUpVideo(u.id,u.mid);}));acts.appendChild(mkBtn('删除',function(){deleteUp(u.id);}));card.appendChild(acts);root.appendChild(back);root.appendChild(card);document.body.appendChild(root);requestAnimationFrame(function(){root.classList.add('open');});back.addEventListener('click',function(){root.classList.remove('open');setTimeout(function(){root.remove();},260);});}function setupCollapsible(){var st=document.createElement('style');st.textContent=`.card.section{padding:0;overflow:hidden}.card.section>.section-head{width:100%;background:transparent;border:0;display:flex;align-items:center;gap:10px;padding:14px 16px;font-size:17px;font-weight:700;color:#172033;cursor:pointer;margin:0;box-shadow:none}.card.section>.section-head:before{content:'−';width:22px;height:22px;line-height:20px;text-align:center;border-radius:7px;background:#eef2f8;color:#3b475e;transition:transform .3s ease}.card.section.collapsed>.section-head:before{content:'+';transform:rotate(0deg)}.card.section>.section-body{display:grid;grid-template-rows:1fr;transition:grid-template-rows .3s ease}.card.section.collapsed>.section-body{grid-template-rows:0fr}.card.section>.section-body>.section-inner{overflow:hidden;min-height:0;padding:0 16px 16px}.up-compact-item{background:#fff;border:1px solid #e4eaf3;border-radius:12px;padding:12px;margin-bottom:10px;box-shadow:0 8px 20px rgba(25,38,72,.05);transition:box-shadow .2s ease}.up-compact-item:hover{box-shadow:0 12px 24px rgba(25,38,72,.09)}.up-compact-name{background:transparent;border:0;color:#1e2a46;font-weight:700;font-size:15px;cursor:pointer;padding:0;margin:0;box-shadow:none}.up-compact-detail{display:none;padding-top:10px;animation:fadeIn .25s ease}`;document.head.appendChild(st);document.querySelectorAll('.card').forEach(function(card){if(card.dataset.collapse==='1')return;card.dataset.collapse='1';card.classList.add('section');var h=card.querySelector('h2');var head=document.createElement('button');head.className='section-head';head.type='button';if(h){head.textContent=h.textContent;h.remove();}else{head.textContent='折叠区域';}var body=document.createElement('div');body.className='section-body';var inner=document.createElement('div');inner.className='section-inner';while(card.firstChild){inner.appendChild(card.firstChild);}card.appendChild(head);card.appendChild(body);body.appendChild(inner);if(head.textContent.indexOf('全局设置')>=0)card.classList.add('collapsed');head.addEventListener('click',function(){card.classList.toggle('collapsed');});});}setupCollapsible();loadSettings();loadLogs();loadOverview();setInterval(function(){loadLogs();loadOverview();},15000);\n</script>\n</body>\n</html>";

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = (url.pathname || '/').replace(/\/+$/, '') || '/';
    if (path === '/' || path === '/index.html' || path === '/ui') {
      return html(UI_HTML);
    }
    if (path.startsWith('/api/')) {
      return handleApi(request, env);
    }
    return json({ ok: false, error: 'Not found' }, 404);
  },
  async scheduled(event, env, ctx) {
    ctx.waitUntil(scheduledCheck(env));
  }
};
