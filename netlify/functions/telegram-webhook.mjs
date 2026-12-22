import { timingSafeEqual } from 'node:crypto';

const env = process.env;
const SUPABASE_URL = (env.SUPABASE_URL || '').replace(/\/$/, '');
// Prefer the current Supabase Secret API key. The legacy service_role key remains supported.
const SUPABASE_SECRET_KEY = env.SUPABASE_SECRET_KEY || '';
const SUPABASE_LEGACY_SERVICE_ROLE_KEY = env.SUPABASE_SERVICE_ROLE_KEY || '';
const SUPABASE_KEY = SUPABASE_SECRET_KEY || SUPABASE_LEGACY_SERVICE_ROLE_KEY;
const BOT_TOKEN = env.TELEGRAM_BOT_TOKEN || '';
const WEBHOOK_SECRET = env.TELEGRAM_WEBHOOK_SECRET || '';

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });
}

function secretMatches(expected, received) {
  if (!expected || !received) return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(received);
  return a.length === b.length && timingSafeEqual(a, b);
}

async function db(table, { method = 'GET', filters = {}, body, prefer } = {}) {
  const query = new URLSearchParams(filters);
  const url = SUPABASE_URL + '/rest/v1/' + table + (query.size ? '?' + query.toString() : '');
  const headers = {
    apikey: SUPABASE_KEY,
    accept: 'application/json',
  };
  // Current sb_secret_ keys are opaque API keys, not JWTs: send them only as apikey.
  // Legacy service_role keys are JWTs and also need the Authorization Bearer header.
  if (!SUPABASE_SECRET_KEY && SUPABASE_LEGACY_SERVICE_ROLE_KEY) {
    headers.authorization = 'Bearer ' + SUPABASE_LEGACY_SERVICE_ROLE_KEY;
  }
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (prefer) headers.prefer = prefer;

  const res = await fetch(url, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const raw = await res.text();
  if (!res.ok) throw new Error('Supabase ' + table + ' (' + res.status + '): ' + raw.slice(0, 250));
  return raw ? JSON.parse(raw) : null;
}

const readRows = (table, filters) => db(table, { filters });
const addRows = (table, body) => db(table, {
  method: 'POST', body, prefer: 'return=representation',
});
const changeRows = (table, filters, body) => db(table, {
  method: 'PATCH', filters, body, prefer: 'return=representation',
});

async function telegram(method, payload) {
  const res = await fetch('https://api.telegram.org/bot' + BOT_TOKEN + '/' + method, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const result = await res.json().catch(() => ({}));
  if (!res.ok || !result.ok) throw new Error('Telegram ' + method + ': ' + (result.description || res.status));
  return result;
}

function formatMoney(amount) {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency', currency: 'IDR', maximumFractionDigits: 0,
  }).format(Number(amount || 0));
}

function formatDate(value) {
  if (!value) return 'waktu belum tersedia';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return new Intl.DateTimeFormat('id-ID', {
    dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Jakarta',
  }).format(d) + ' WIB';
}

function normalise(value) {
  return String(value || '').toLocaleLowerCase('id-ID')
    .replace(/[^\p{L}\p{N}\s/\-]/gu, ' ').replace(/\s+/g, ' ').trim();
}

function includesAny(text, words) {
  return words.some((word) => text.includes(word));
}

async function getUser(chatId, from = {}) {
  const username = from.username ? String(from.username).replace(/^@/, '') : null;
  const fullName = [from.first_name, from.last_name].filter(Boolean).join(' ').trim() || 'Pengguna Telegram';
  const columns = 'id,telegram_chat_id,username,full_name,role,is_verified,verification_code,room_label,bot_blocked';

  const existing = await readRows('telegram_users', {
    select: columns, telegram_chat_id: 'eq.' + chatId, limit: '1',
  });
  if (existing && existing[0]) {
    await changeRows('telegram_users', { id: 'eq.' + existing[0].id }, {
      username: username || existing[0].username,
      full_name: fullName,
      bot_blocked: false,
    });
    return { ...existing[0], username: username || existing[0].username, full_name: fullName };
  }

  if (username && /^[A-Za-z0-9_]+$/.test(username)) {
    const preregistered = await readRows('telegram_users', {
      select: columns, username: 'ilike.' + username, telegram_chat_id: 'is.null', limit: '1',
    });
    if (preregistered && preregistered[0]) {
      const linked = await changeRows('telegram_users', { id: 'eq.' + preregistered[0].id }, {
        telegram_chat_id: chatId, username, full_name: fullName, bot_blocked: false,
      });
      return linked[0] || preregistered[0];
    }
  }

  const created = await addRows('telegram_users', {
    telegram_chat_id: chatId, username, full_name: fullName,
    role: 'public', is_verified: false, bot_blocked: false,
  });
  if (!created || !created[0]) throw new Error('Gagal membuat data pengguna Telegram.');
  return created[0];
}

async function getSettings() {
  const rows = await readRows('site_settings', {
    select: 'setting_key,setting_value',
    setting_key: 'in.(kost_name,official_address,official_phone,official_phone_label,survey_hours,survey_hours_compact)',
  }).catch(() => []);
  return Object.fromEntries((rows || []).map((x) => [x.setting_key, x.setting_value]));
}

async function getRooms() {
  const [types, units] = await Promise.all([
    readRows('room_types', {
      select: 'id,name,short_label,dimensions,floors_info,monthly_price,description,is_active',
      is_active: 'eq.true', order: 'monthly_price.desc,id.asc',
    }),
    readRows('room_units', {
      select: 'id,room_type_id,room_number,floor,status,updated_at', order: 'room_number.asc',
    }),
  ]);
  const allUnits = units || [];
  const roomTypes = (types || []).map((type) => {
    const matched = allUnits.filter((u) => Number(u.room_type_id) === Number(type.id));
    const available = matched.filter((u) => u.status === 'available');
    return { ...type, units: matched, available, available_count: available.length };
  });
  return {
    types: roomTypes,
    units: allUnits,
    total: allUnits.length,
    available: allUnits.filter((u) => u.status === 'available').length,
    updated: allUnits.reduce((latest, u) =>
      !latest || new Date(u.updated_at) > new Date(latest) ? u.updated_at : latest, null),
  };
}

async function getDocs(isTenant, category) {
  const filters = {
    select: 'category,title,content,keywords,visibility',
    approval_status: 'eq.approved',
    is_active: 'eq.true',
    visibility: isTenant ? 'in.(public,tenant_only)' : 'eq.public',
    order: 'id.asc',
  };
  if (category) filters.category = 'eq.' + category;
  return await readRows('knowledge_documents', filters) || [];
}

async function getAnnouncements(isTenant) {
  return await readRows('announcements', {
    select: 'title,body,category,sent_at,created_at',
    visibility: isTenant ? 'in.(public,tenant_only)' : 'eq.public',
    order: 'sent_at.desc.nullslast,created_at.desc',
    limit: '4',
  }) || [];
}

async function verifyTenant(code, user) {
  const cleanCode = String(code || '').trim().toUpperCase();
  if (!/^[A-Z0-9-]{4,32}$/.test(cleanCode)) {
    return 'Format kode verifikasi tidak valid. Minta kode resmi kepada Pemilik/Admin Kost TinTin.';
  }

  const found = await readRows('telegram_users', {
    select: 'id,telegram_chat_id,role,is_verified,room_label,verification_code',
    verification_code: 'eq.' + cleanCode,
    is_verified: 'eq.false',
    limit: '1',
  });
  if (!found || !found[0]) {
    return 'Kode tidak ditemukan atau sudah pernah digunakan. Hubungi Pemilik/Admin Kost TinTin untuk meminta kode baru.';
  }

  const target = found[0];
  if (target.telegram_chat_id && String(target.telegram_chat_id) !== String(user.telegram_chat_id)) {
    return 'Kode ini sudah terhubung dengan akun Telegram lain. Hubungi Pemilik/Admin Kost TinTin.';
  }

  // Konsumsi kode secara atomik: permintaan kedua tidak dapat memakai kode yang sama.
  const consumed = await changeRows('telegram_users', {
    id: 'eq.' + target.id,
    verification_code: 'eq.' + cleanCode,
    is_verified: 'eq.false',
  }, {
    is_verified: true,
    verification_code: null,
    verified_at: new Date().toISOString(),
    role: 'active_tenant',
  });
  if (!consumed || !consumed.length) {
    return 'Kode sudah digunakan. Hubungi Pemilik/Admin Kost TinTin untuk meminta kode baru.';
  }

  if (Number(target.id) !== Number(user.id)) {
    await changeRows('telegram_users', { id: 'eq.' + user.id }, {
      role: 'active_tenant',
      is_verified: true,
      verified_at: new Date().toISOString(),
      room_label: target.room_label || user.room_label || null,
    });
  }

  return 'Verifikasi berhasil. Akun Telegram ini sekarang berstatus penghuni aktif terverifikasi. Informasi khusus penghuni dapat diakses melalui bot.';
}

async function getKnowledgeReply(query, isTenant) {
  const docs = await getDocs(isTenant);
  const words = normalise(query).split(' ').filter((w) => w.length >= 3);
  let winner = null;
  let best = 0;
  for (const doc of docs) {
    const hay = normalise([doc.title, doc.keywords, doc.content].join(' '));
    const meta = normalise([doc.title, doc.keywords].join(' '));
    let score = 0;
    let count = 0;
    for (const word of words) {
      if (hay.includes(word)) {
        count += 1;
        score += meta.includes(word) ? 3 : 1;
      }
    }
    if (score > best) { best = score; winner = { doc, count }; }
  }
  if (winner && (winner.count >= 2 || (winner.count === 1 && words.length <= 2 && best >= 3))) {
    return winner.doc.title + '\n' + winner.doc.content;
  }
  return null;
}

async function groundedGeminiReply(prompt, user, isTenant, rooms, settings) {
  const apiKey = env.GEMINI_API_KEY || '';
  if (!apiKey) return null;

  const recent = await readRows('ai_chat_history', {
    select: 'role,content', telegram_user_id: 'eq.' + user.id,
    order: 'id.desc', limit: '12',
  }).catch(() => []);
  const docs = await getDocs(isTenant);
  const announcements = await getAnnouncements(isTenant);
  const contact = [
    'Alamat: ' + (settings.official_address || env.KOST_OFFICIAL_ADDRESS || 'belum diatur'),
    'Kontak: ' + (settings.official_phone_label || env.KOST_OFFICIAL_PHONE_LABEL || 'belum diatur'),
    'Jam survei: ' + (settings.survey_hours || env.KOST_SURVEY_HOURS || 'belum diatur'),
  ].join('\n');
  const roomText = (rooms.types || []).map((r) =>
    r.name + ': ' + formatMoney(r.monthly_price) + '/bulan, tersedia ' +
    r.available_count + ' unit. ' + r.description).join('\n');
  const docText = docs.map((d) => '[' + d.category + '] ' + d.title + ': ' + d.content).join('\n');
  const annText = announcements.map((a) =>
    '[' + a.category + '] ' + a.title + ': ' + a.body).join('\n');

  const history = (recent || []).reverse().map((h) => ({
    role: h.role === 'model' ? 'model' : 'user',
    parts: [{ text: String(h.content || '').slice(0, 4000) }],
  }));
  const contents = history.concat([{ role: 'user', parts: [{ text: prompt }] }]);
  const access = isTenant
    ? 'Pengguna adalah penghuni aktif yang telah terverifikasi.'
    : 'Pengguna adalah publik. Jangan mengungkap password Wi-Fi, tata tertib internal, kode verifikasi, atau identitas penghuni.';
  const system = 'Anda adalah Tintint Kost Assistant, asisten resmi Kost TinTin. Jawab ringkas, ramah, dalam bahasa Indonesia. ' +
    access + ' Gunakan hanya fakta Kost TinTin di bawah ini. Jangan mengarang harga, alamat, fasilitas, atau ketersediaan. ' +
    'Jika data tidak memuat jawabannya, katakan belum ada informasi dan arahkan ke kontak resmi.\n' +
    contact + '\nDATA KAMAR:\n' + roomText + '\nBASIS PENGETAHUAN:\n' + docText +
    '\nPENGUMUMAN:\n' + annText;

  const model = env.GEMINI_DEFAULT_MODEL || 'gemini-2.5-flash';
  const url = 'https://generativelanguage.googleapis.com/v1beta/models/' +
    encodeURIComponent(model) + ':generateContent?key=' + encodeURIComponent(apiKey);
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    signal: AbortSignal.timeout(25000),
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents,
      generationConfig: { temperature: 0.3, maxOutputTokens: 700 },
    }),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error('Gemini API gagal (' + response.status + ').');
  const answer = (result.candidates?.[0]?.content?.parts || [])
    .map((part) => part.text || '').filter(Boolean).join('\n').trim();
  if (!answer) return null;

  await db('ai_chat_history', {
    method: 'POST',
    body: [
      { telegram_user_id: user.id, role: 'user', content: String(prompt).slice(0, 8000) },
      { telegram_user_id: user.id, role: 'model', content: answer.slice(0, 16000) },
    ],
    prefer: 'return=minimal',
  }).catch(() => {});
  return answer;
}

async function logChat(userId, query, intent, reply, answered, startedAt) {
  await addRows('chat_logs', {
    telegram_user_id: userId,
    channel: 'telegram',
    query_text: String(query).slice(0, 8000),
    matched_intent: intent,
    response_text: String(reply).slice(0, 16000),
    is_answered: answered,
    response_time_ms: Date.now() - startedAt,
  }).catch(() => {});
}

async function makeReply(query, user) {
  const q = normalise(query);
  const tenant = user.role === 'active_tenant' && user.is_verified === true;
  const settings = await getSettings();
  const rooms = await getRooms();
  const contact = settings.official_phone_label || env.KOST_OFFICIAL_PHONE_LABEL ||
    settings.official_phone || env.KOST_OFFICIAL_PHONE || 'Kontak admin belum dikonfigurasi.';
  const address = settings.official_address || env.KOST_OFFICIAL_ADDRESS || 'Alamat belum dikonfigurasi.';
  const hours = settings.survey_hours || env.KOST_SURVEY_HOURS || 'Jadwal survei belum dikonfigurasi.';
  const options = [
    [{ text: 'Kamar kosong', callback_data: '/kamar' }],
    [{ text: 'Harga kamar', callback_data: '/harga' }],
    [{ text: 'Fasilitas', callback_data: '/fasilitas' }],
  ];
  const menu = { inline_keyboard: options };

  if (q === '/start' || q === 'start' || q === 'halo' || q === 'hai' || q === 'menu') {
    return { intent: 'start', answered: true, reply:
      'Halo! Saya Tintint Kost Assistant, asisten informasi resmi Kost TinTin.\n\n' +
      'Silakan pilih topik:\n/kamar — Ketersediaan kamar\n/harga — Tarif kamar\n/fasilitas — Fasilitas kost\n/pengumuman — Pengumuman terbaru\n/aturan — Tata tertib\n/lokasi — Alamat dan kontak\n/verifikasi KODE — Verifikasi penghuni', markup: menu };
  }

  if (includesAny(q, ['siapa yang tinggal', 'siapa penghuni', 'nama penghuni', 'penghuni kamar', 'identitas penghuni', 'kontak penghuni'])) {
    return { intent: 'privacy_guard', answered: true, reply:
      'Maaf, identitas dan data pribadi penghuni bersifat rahasia. Saya dapat membantu memeriksa ketersediaan kamar tanpa membuka identitas penghuni.' };
  }

  if (q.startsWith('/verifikasi')) {
    const code = String(query).trim().split(/\s+/)[1] || '';
    const reply = code ? await verifyTenant(code, user) :
      'Untuk verifikasi, ketik /verifikasi KODE_PENGHUNI. Kode diberikan oleh Pemilik/Admin Kost TinTin.';
    return { intent: 'verification', answered: true, reply };
  }

  if (includesAny(q, ['password wifi', 'pass wifi', 'sandi wifi', 'kata sandi wifi', 'kode wifi', 'pw wifi', 'login wifi'])) {
    if (!tenant) return { intent: 'wifi_guard', answered: true, reply:
      'Password Wi-Fi hanya tersedia untuk penghuni aktif yang sudah terverifikasi. Ketik /verifikasi KODE_PENGHUNI untuk membuka akses.' };
    const docs = await getDocs(true, 'rules');
    const wifi = docs.find((d) => includesAny(normalise(d.title + ' ' + d.keywords), ['password wifi', 'kredensial wifi', 'ssid']));
    return { intent: 'wifi', answered: true, reply: wifi ? wifi.content :
      'Informasi Wi-Fi khusus penghuni belum dimasukkan oleh admin.' };
  }

  if (q === '/kamar' || includesAny(q, ['kamar kosong', 'kamar tersedia', 'ada kamar', 'unit kosong', 'cek kamar', 'ketersediaan'])) {
    if (!rooms.types.length) return { intent: 'rooms', answered: false, reply: 'Data kamar belum dimigrasikan ke Supabase. Bot sudah terhubung, tetapi data kamar belum tersedia.' };
    const lines = ['Ketersediaan kamar Kost TinTin: ' + rooms.available + ' dari ' + rooms.total + ' unit tersedia.'];
    for (const type of rooms.types) {
      const nums = type.available.map((u) => u.room_number).join(', ') || 'Penuh';
      lines.push(type.name + ' (' + formatMoney(type.monthly_price) + '/bulan): ' +
        type.available_count + ' tersedia — ' + nums);
    }
    lines.push('Data diperbarui: ' + formatDate(rooms.updated) + '.');
    return { intent: 'rooms', answered: true, reply: lines.join('\n') };
  }

  if (q === '/harga' || includesAny(q, ['harga', 'tarif', 'biaya', 'sewa kamar', 'bulanan'])) {
    if (!rooms.types.length) return { intent: 'pricing', answered: false, reply: 'Data tipe kamar dan harga belum dimigrasikan ke Supabase.' };
    return { intent: 'pricing', answered: true, reply: 'Tarif kamar Kost TinTin:\n' +
      rooms.types.map((r) => r.name + ' (' + r.dimensions + '): ' +
        formatMoney(r.monthly_price) + '/bulan.\nTermasuk: ' + r.description).join('\n\n') };
  }

  if (q === '/fasilitas' || includesAny(q, ['fasilitas', 'wifi', 'wi fi', 'dapur', 'kulkas', 'parkir', 'cctv', 'air bersih'])) {
    const docs = await getDocs(tenant, 'facility');
    if (!docs.length) return { intent: 'facilities', answered: false, reply: 'Data fasilitas belum dimigrasikan ke Supabase.' };
    return { intent: 'facilities', answered: true, reply: 'Fasilitas resmi Kost TinTin:\n' +
      docs.map((d) => '• ' + d.title + ': ' + d.content).join('\n') };
  }

  if (q === '/pengumuman' || includesAny(q, ['pengumuman', 'info terbaru', 'pemeliharaan', 'gangguan', 'maintenance'])) {
    const rows = await getAnnouncements(tenant);
    if (!rows.length) return { intent: 'announcements', answered: false, reply: 'Belum ada pengumuman yang dimigrasikan ke Supabase.' };
    return { intent: 'announcements', answered: true, reply: 'Pengumuman Kost TinTin:\n' +
      rows.map((a) => '• ' + a.title + ' (' + formatDate(a.sent_at || a.created_at) + ')\n' + a.body).join('\n\n') };
  }

  if (q === '/aturan' || includesAny(q, ['aturan', 'tata tertib', 'peraturan', 'tamu', 'jam malam', 'gerbang'])) {
    const docs = await getDocs(tenant, 'rules');
    if (!docs.length) return { intent: 'rules', answered: false, reply: 'Data tata tertib belum dimigrasikan ke Supabase.' };
    const visible = tenant ? docs : docs.filter((d) => d.visibility === 'public');
    return { intent: 'rules', answered: true, reply: 'Tata tertib Kost TinTin:\n' +
      visible.map((d) => '• ' + d.title + ': ' + d.content).join('\n') };
  }

  if (q === '/lokasi' || includesAny(q, ['lokasi', 'alamat', 'kontak', 'whatsapp', 'telepon', 'survei', 'survey'])) {
    return { intent: 'location', answered: true, reply:
      'Lokasi dan kontak Kost TinTin:\nAlamat: ' + address +
      '\nKontak: ' + contact + '\nJadwal survei: ' + hours };
  }

  const knowledge = await getKnowledgeReply(query, tenant);
  if (knowledge) return { intent: 'knowledge_base', answered: true, reply: knowledge };

  try {
    const ai = await groundedGeminiReply(query, user, tenant, rooms, settings);
    if (ai) return { intent: 'gemini_ai', answered: true, reply: ai };
  } catch (error) {
    console.error('Gemini error:', error.message);
  }

  return { intent: 'fallback', answered: false, reply:
    'Maaf, saya belum menemukan informasi resmi untuk pertanyaan tersebut. Silakan hubungi admin Kost TinTin: ' + contact };
}

export default async (request) => {
  if (request.method === 'GET') return json({ ok: true, service: 'Kost TinTin Telegram webhook' });
  if (request.method !== 'POST') return json({ ok: false, error: 'Method not allowed' }, 405);

  const receivedSecret = request.headers.get('x-telegram-bot-api-secret-token') || '';
  if (!secretMatches(WEBHOOK_SECRET, receivedSecret)) return json({ ok: false, error: 'Unauthorized' }, 403);

  if (!SUPABASE_URL || !SUPABASE_KEY || !BOT_TOKEN) {
    console.error('Environment variables Supabase/Telegram belum lengkap.');
    return json({ ok: false, error: 'Server configuration incomplete' }, 500);
  }

  let update;
  try {
    update = await request.json();
  } catch {
    return json({ ok: false, error: 'Invalid JSON' }, 400);
  }

  const callback = update.callback_query || null;
  const message = update.message || callback?.message || null;
  const chatId = message?.chat?.id;
  const text = callback?.data || message?.text || '';
  if (callback?.id) {
    await fetch('https://api.telegram.org/bot' + BOT_TOKEN + '/answerCallbackQuery', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ callback_query_id: callback.id }),
    }).catch(() => {});
  }
  if (!chatId || !String(text).trim()) return json({ ok: true, processed: false });

  const startedAt = Date.now();
  try {
    const from = callback?.from || message?.from || {};
    const user = await getUser(String(chatId), from);
    const result = await makeReply(String(text), user);
    await logChat(user.id, String(text), result.intent, result.reply, result.answered, startedAt);
    await telegram('sendMessage', {
      chat_id: chatId,
      text: String(result.reply || 'Maaf, belum ada jawaban.').slice(0, 3900),
      ...(result.markup ? { reply_markup: result.markup } : {}),
    });
    return json({ ok: true, processed: true });
  } catch (error) {
    console.error('Kost TinTin webhook error:', error.message);
    return json({ ok: false, error: 'Internal server error' }, 500);
  }
};
