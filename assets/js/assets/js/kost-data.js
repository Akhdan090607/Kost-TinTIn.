/**
 * Shared client-side data store for the static HTML / GitHub Pages version of Kost Tintin.
 * Changes made in dashboard.html are persisted in localStorage for the current browser.
 */
(function (global) {
  const STORAGE_KEY = 'kost_tintin_static_state_v1';

  const DEFAULT_STATE = {
    settings: {
      kost_name: 'Kost Tintin',
      kost_tagline: 'Pusat Informasi Resmi',
      bot_username: '@TintintKostBot',
      official_phone: '+6281391729208',
      official_phone_wa: '6281391729208',
      official_owner: 'Ibu Trinari',
      official_phone_label: '+6281391729208 (Ibu Trinari)',
      official_address: 'Jl. Palagan, Gondong, Donoharjo, Kec Ngaglik, Kabupaten Sleman (Akses dekat dengan kampus & Lokasi kost tepi jalan raya)',
      official_address_short: 'Jl. Palagan, Gondong, Donoharjo, Kec Ngaglik, Kabupaten Sleman',
      survey_hours: 'Senin – Sabtu, 09:00 – 17:00 WIB',
      survey_hours_compact: 'Senin–Sabtu, 09:00–17:00 WIB',
      hero_image: 'assets/images/kost-tintin-hero.jpg',
      facility_image: 'assets/images/facility-kitchen.svg',
      last_updated: '2026-12-06T21:41:00+07:00',
    },
    roomType: {
      slug: 'standar',
      name: 'Kamar Standar',
      dimensions: 'Ukuran 3 x 3 m',
      floors_info: 'Lantai 1',
      monthly_price: 700000,
      description: 'Termasuk kasur, meja, lemari, air, Wi-Fi, dan kamar mandi dalam.',
      facilities: [
        { icon: 'bed', label: 'Kasur' },
        { icon: 'desk', label: 'Meja' },
        { icon: 'door_sliding', label: 'Lemari' },
        { icon: 'water_drop', label: 'Air' },
        { icon: 'wifi', label: 'Wi-Fi' },
        { icon: 'bathtub', label: 'Kamar mandi dalam' },
      ],
    },
    units: [
      { id: 1, room_number: 'A-02', floor: 'Lantai 1', status: 'occupied' },
      { id: 2, room_number: 'A-04', floor: 'Lantai 1', status: 'available' },
      { id: 3, room_number: 'A-07', floor: 'Lantai 1', status: 'available' },
      { id: 4, room_number: 'B-01', floor: 'Lantai 1', status: 'occupied' },
      { id: 5, room_number: 'B-02', floor: 'Lantai 1', status: 'available' },
      { id: 6, room_number: 'B-05', floor: 'Lantai 1', status: 'available' },
    ],
    facilities: [
      {
        icon: 'wifi',
        title: 'Wi-Fi 100 Mbps',
        content: 'Akses internet stabil untuk belajar, kuliah daring, dan kerja remote.',
      },
      {
        icon: 'water_drop',
        title: 'Air Bersih 24 Jam',
        content: 'Sumur bor dengan tandon cadangan dan jadwal kuras rutin bulanan.',
      },
      {
        icon: 'cooking',
        title: 'Dapur & Kulkas Bersama',
        content: 'Kompor gas, dispenser air minum, kulkas, dan area cuci piring bersih.',
      },
      {
        icon: 'two_wheeler',
        title: 'Parkir Motor & CCTV',
        content: 'Area parkir beratap dengan gerbang terkunci dan pantauan keamanan 24 jam.',
      },
    ],
    rules: [
      'Jam bertamu maksimal pukul 22:00 WIB di area ruang tamu bersama. Tamu tidak diperkenankan masuk ke area kamar tanpa izin pengelola.',
      'Penghuni wajib menjaga ketenangan setelah pukul 23:00 WIB dan menjaga kebersihan dapur, kulkas, serta area cuci piring bersama.',
    ],
    announcements: [
      {
        id: 1,
        title: 'Pemeliharaan Router Wi-Fi',
        body: 'Koneksi Wi-Fi akan di-restart pukul 22:00 WIB selama 15 menit untuk pembaruan perangkat.',
        category: 'pemeliharaan',
        created_at: '29 Nov 2026, 19:00 WIB',
      },
      {
        id: 2,
        title: 'Jadwal Kuras Tandon Air Bulanan',
        body: 'Pembersihan tandon dijadwalkan Minggu, 6 Des 2026 pukul 09:00–11:00 WIB. Mohon tampung air secukupnya sebelum pukul 09:00.',
        category: 'umum',
        created_at: '27 Nov 2026, 10:15 WIB',
      },
    ],
    surveys: [],
    verified_codes: ['TNT-A02-2026', 'TNT-B01-2026', 'TNT-A04-2026'],
    wifi_secret: 'SSID: KostTintin_L1 (Password diberikan langsung kepada penghuni aktif terverifikasi oleh Ibu Trinari).',
    internal_rules: '1) Gerbang utama dikunci pukul 23:30 WIB (gunakan kunci masing-masing). 2) Alat listrik berdaya tinggi (>500W) wajib lapor pengelola. 3) Tamu keluarga menginap wajib konfirmasi H-1 kepada Ibu Trinari.',
  };

  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return clone(DEFAULT_STATE);
      const parsed = JSON.parse(raw);
      return {
        ...clone(DEFAULT_STATE),
        ...parsed,
        settings: { ...clone(DEFAULT_STATE.settings), ...(parsed.settings || {}) },
        roomType: { ...clone(DEFAULT_STATE.roomType), ...(parsed.roomType || {}) },
      };
    } catch (e) {
      return clone(DEFAULT_STATE);
    }
  }

  function saveState(state) {
    state.settings.last_updated = new Date().toISOString();
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    return state;
  }

  function resetState() {
    localStorage.removeItem(STORAGE_KEY);
    return clone(DEFAULT_STATE);
  }

  function formatRupiah(amount) {
    const n = Number(amount) || 0;
    return 'Rp ' + n.toLocaleString('id-ID');
  }

  function formatDateID(iso, withTime) {
    const d = iso ? new Date(iso) : new Date();
    if (isNaN(d.getTime())) return '6 Des 2026';
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agt', 'Sep', 'Okt', 'Nov', 'Des'];
    const base = `${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear()}`;
    if (!withTime) return base;
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return `${base}, ${hh}:${mm} WIB`;
  }

  function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str == null ? '' : String(str);
    return div.innerHTML;
  }

  function getSummary(state) {
    const units = state.units || [];
    const available = units.filter((u) => u.status === 'available');
    const occupied = units.filter((u) => u.status === 'occupied');
    const maintenance = units.filter((u) => u.status === 'maintenance');
    return {
      total: units.length,
      available: available.length,
      occupied: occupied.length,
      maintenance: maintenance.length,
      availableNumbers: available.map((u) => u.room_number),
    };
  }

  function statusBadgeHtml(status) {
    if (status === 'available') {
      return '<span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-light-secondary-container text-light-on-secondary-container"><span class="w-1.5 h-1.5 rounded-full bg-light-primary" aria-hidden="true"></span><span class="text-label-sm">Tersedia</span></span>';
    }
    if (status === 'maintenance') {
      return '<span class="inline-flex items-center px-3 py-1 rounded-full bg-light-tertiary-container text-light-on-tertiary-container"><span class="text-label-sm">Perbaikan</span></span>';
    }
    return '<span class="inline-flex items-center px-3 py-1 rounded-full bg-light-surface-container-high text-light-on-surface-variant"><span class="text-label-sm">Terisi</span></span>';
  }

  function categoryBadgeInfo(cat) {
    if (cat === 'darurat') return { label: 'Darurat', cls: 'bg-light-tertiary-container text-light-on-tertiary-container' };
    if (cat === 'pemeliharaan') return { label: 'Pemeliharaan', cls: 'bg-light-tertiary-container text-light-on-tertiary-container' };
    return { label: 'Info Umum', cls: 'bg-light-secondary-container text-light-on-secondary-container' };
  }

  function answerAssistant(query, isVerified) {
    const state = loadState();
    const summary = getSummary(state);
    const rt = state.roomType;
    const raw = (query || '').trim();
    const q = raw.toLowerCase();

    const verMatch = raw.match(/^\/?verifikasi(?:\s+([a-z0-9-]+))?$/i);
    if (verMatch) {
      const code = (verMatch[1] || '').toUpperCase();
      if (!code) {
        return {
          reply: 'Untuk verifikasi penghuni aktif, ketik:\n/verifikasi <KODE>\nContoh: /verifikasi TNT-A02-2026',
          verified: isVerified,
          suggestions: [],
        };
      }
      if (state.verified_codes.includes(code)) {
        sessionStorage.setItem('kost_tintin_verified', '1');
        return {
          reply: 'Verifikasi berhasil! Status Anda kini Penghuni Aktif Terverifikasi. Anda bisa menanyakan password Wi-Fi dan tata tertib internal.',
          verified: true,
          suggestions: [
            { label: 'Info Wi-Fi penghuni', query: 'Apa password wifi?' },
            { label: 'Tata tertib internal', query: 'Tata tertib internal lengkap' },
          ],
        };
      }
      return {
        reply: `Kode "${code}" tidak ditemukan. Hubungi ${state.settings.official_phone_label} untuk mendapatkan kode penghuni.`,
        verified: isVerified,
        suggestions: [],
      };
    }

    // Privacy guard
    if (/siapa yang tinggal|nama penghuni|siapa di kamar|penghuni kamar|identitas penghuni|hp penghuni/.test(q)) {
      return {
        reply: 'Maaf, demi privasi penghuni Kost Tintin, informasi siapa yang menempati kamar tertentu bersifat rahasia.\n\nSaya dapat membantu menampilkan unit yang masih tersedia.',
        verified: isVerified,
        suggestions: [{ label: 'Cek kamar kosong', query: '/kamar' }],
      };
    }

    // Wi-Fi password guard
    if (/password wifi|pass wifi|sandi wifi|pw wifi|kode wifi/.test(q)) {
      if (isVerified) {
        return {
          reply: 'Info Wi-Fi (Khusus Penghuni Aktif):\n' + state.wifi_secret,
          verified: true,
          suggestions: [],
        };
      }
      return {
        reply: 'Maaf, password Wi-Fi bersifat privasi khusus penghuni aktif.\n\nKetik /verifikasi <KODE> jika Anda penghuni aktif (contoh demo: /verifikasi TNT-A02-2026).',
        verified: false,
        suggestions: [{ label: 'Cek fasilitas Wi-Fi', query: '/fasilitas' }],
      };
    }

    // Rooms & pricing
    if (/\/kamar|kamar kosong|tersedia|ada kamar|unit kosong|\/harga|harga|tarif|biaya|sewa kamar|berapa/.test(q)) {
      const unitStr = summary.available > 0 ? summary.availableNumbers.join(', ') : 'Saat ini penuh';
      return {
        reply: `Ketersediaan ${rt.name} (${rt.dimensions}, ${rt.floors_info}):\n• Tarif: ${formatRupiah(rt.monthly_price)}/bln\n• Status: ${summary.available} tersedia dari ${summary.total} unit\n• Unit kosong: ${unitStr}\n• Fasilitas: ${rt.facilities.map((f) => f.label).join(', ')}\n\nData per ${formatDateID(state.settings.last_updated, true)}. Konfirmasi akhir: ${state.settings.official_phone_label}.`,
        verified: isVerified,
        suggestions: [
          { label: 'Lokasi & kontak', query: '/lokasi' },
          { label: 'Aturan tamu', query: '/aturan' },
        ],
      };
    }

    // Announcements
    if (/\/pengumuman|pengumuman|kabar|info terbaru|tandon|router|pemeliharaan|gangguan/.test(q)) {
      const list = state.announcements.slice(0, 3).map((a) => `• [${categoryBadgeInfo(a.category).label}] ${a.title} (${a.created_at})\n  ${a.body}`);
      return {
        reply: list.length ? 'Arsip Pengumuman Resmi:\n' + list.join('\n') : 'Belum ada pengumuman resmi.',
        verified: isVerified,
        suggestions: [{ label: 'Info Wi-Fi & air', query: '/fasilitas' }],
      };
    }

    // Rules
    if (/\/aturan|aturan|tata tertib|peraturan|tamu|bertamu|jam malam|internal|gerbang/.test(q)) {
      let text = 'Ringkasan Tata Tertib Umum Kost Tintin:\n' + state.rules.map((r) => `• ${r}`).join('\n');
      if (isVerified) {
        text += '\n\nTata Tertib Internal Penghuni Aktif:\n' + state.internal_rules;
      } else {
        text += '\n\nCatatan: Tata tertib internal lengkap & password Wi-Fi khusus penghuni terverifikasi (/verifikasi <KODE>).';
      }
      return {
        reply: text,
        verified: isVerified,
        suggestions: [{ label: 'Cek kamar kosong', query: '/kamar' }],
      };
    }

    // Facilities
    if (/\/fasilitas|fasilitas|wifi|wi-fi|\bair\b|dapur|kulkas|parkir|cctv|kasur|meja|lemari/.test(q)) {
      const roomFac = rt.facilities.map((f) => f.label).join(', ');
      const sharedFac = state.facilities.map((f) => `• ${f.title}: ${f.content}`).join('\n');
      return {
        reply: `Fasilitas ${rt.name}:\n${roomFac}\n\nFasilitas Bersama:\n${sharedFac}`,
        verified: isVerified,
        suggestions: [{ label: 'Pengumuman terbaru', query: '/pengumuman' }],
      };
    }

    // Location & contact
    if (/\/lokasi|\/kontak|lokasi|alamat|dimana|kontak|nomor|telepon|whatsapp|\bwa\b|survei|survey/.test(q)) {
      return {
        reply: `Lokasi & Kontak Resmi Kost Tintin:\n• Alamat: ${state.settings.official_address}\n• Telepon / WA: ${state.settings.official_phone_label}\n• Jadwal Survei: ${state.settings.survey_hours}`,
        verified: isVerified,
        suggestions: [{ label: 'Cek kamar kosong', query: '/kamar' }],
      };
    }

    // Greeting / help
    if (/^\/?(start|help|menu|halo|hai)$/.test(q)) {
      return {
        reply: 'Halo! Saya Tintint Kost Assistant. Pilih topik cepat di bawah atau ketik:\n• /kamar — Ketersediaan & tarif\n• /fasilitas — Fasilitas kamar & bersama\n• /pengumuman — Info terbaru\n• /aturan — Tata tertib\n• /lokasi — Alamat & kontak Ibu Trinari',
        verified: isVerified,
        suggestions: [
          { label: 'Cek kamar kosong', query: '/kamar' },
          { label: 'Info Wi-Fi & air', query: '/fasilitas' },
          { label: 'Aturan tamu', query: '/aturan' },
        ],
      };
    }

    return {
      reply: `Saya belum memiliki data resmi untuk pertanyaan tersebut. Silakan hubungi pengelola resmi di ${state.settings.official_phone_label} (${state.settings.survey_hours_compact}) atau pilih menu cepat:`,
      verified: isVerified,
      suggestions: [
        { label: 'Cek kamar kosong', query: '/kamar' },
        { label: 'Fasilitas', query: '/fasilitas' },
        { label: 'Lokasi & kontak', query: '/lokasi' },
      ],
    };
  }

  global.KostTintin = {
    loadState,
    saveState,
    resetState,
    formatRupiah,
    formatDateID,
    escapeHtml,
    getSummary,
    statusBadgeHtml,
    categoryBadgeInfo,
    answerAssistant,
  };
})(window);
