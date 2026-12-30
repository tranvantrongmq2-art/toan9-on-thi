// ===================================================
// APP.JS - Logic chính Hệ thống Ôn tập Toán lớp 9
// ===================================================

const FIREBASE_CONFIG ={
  apiKey: "AIzaSyByp6U-vsE-PeSRzPj_OhWigq3mA97t4Gg",
  authDomain: "ontaptoan9-9b81b.firebaseapp.com",
  projectId: "ontaptoan9-9b81b",
  storageBucket: "ontaptoan9-9b81b.firebasestorage.app",
  messagingSenderId: "536428023172",
  appId: "1:536428023172:web:6d303bd3ce31ff1aa3e1d1",
  measurementId: "G-TEFSM23VJR"
};
// ---- TRẠNG THÁI ỨNG DỤNG ----
const AppState = {
  student: null,
  currentTopic: null,
  questions: [],
  currentIndex: 0,
  answers: {},
  timer: null,
  timeLeft: 0,
  totalTime: 0,
  startTime: null,
  isSubmitted: false,
  db: null,
  useFirebase: false,
  selectedLevel: null, // 'tb' | 'kha' | 'tot' | 'xs'
  auth: null,
  currentUser: null,
  isTeacher: false,
};

// ---- CHỦ ĐỀ ----
const TOPICS = [
  { id: 'dai-so',   name: 'Đại số',    icon: '🔢', desc: 'Phương trình, hệ phương trình, hàm số', color: '#3b82f6' },
  { id: 'hinh-hoc', name: 'Hình học',  icon: '📐', desc: 'Tam giác, đường tròn, hình không gian',  color: '#10b981' },
  { id: 'tong-hop', name: 'Tổng hợp',  icon: '📚', desc: 'Kết hợp cả đại số và hình học',  color: '#f59e0b' },
];

// ====================================================
// KHỞI TẠO FIREBASE
// ====================================================
function initFirebase() {
  // Kiểm tra config override từ localStorage (từ tính năng nhập nhanh)
  const override = localStorage.getItem('firebase_config_override');
  let config = FIREBASE_CONFIG;
  if (override) {
    try { config = JSON.parse(override); } catch(e) {}
  }

  try {
    if (typeof firebase !== 'undefined' && config.apiKey && config.apiKey !== 'YOUR_API_KEY') {
      // Tránh khởi tạo nhiều lần
      if (!firebase.apps.length) {
        firebase.initializeApp(config);
      }
      AppState.db = firebase.firestore();
      if (typeof firebase.auth === 'function') {
        AppState.auth = firebase.auth();
      }
      AppState.useFirebase = true;
      console.log('✅ Firebase khởi tạo thành công');
    } else {
      console.warn('⚠️ Firebase chưa được cấu hình. Dùng dữ liệu mẫu / localStorage.');
    }
  } catch (error) {
    console.error('❌ Lỗi Firebase:', error);
  }
}

// ====================================================
// FIRESTORE: LƯU VÀ ĐỌC DỮ LIỆU
// ====================================================

// Lưu kết quả bài thi
async function saveResult(resultData) {
  if (AppState.useFirebase && AppState.db) {
    await AppState.db.collection('results').add({
      ...resultData,
      timestamp: firebase.firestore.FieldValue.serverTimestamp(),
    });
  } else {
    // Lưu vào localStorage
    const results = JSON.parse(localStorage.getItem('quiz_results') || '[]');
    results.push({ ...resultData, timestamp: new Date().toISOString() });
    localStorage.setItem('quiz_results', JSON.stringify(results));
  }
}

// Lấy tất cả kết quả
async function fetchResults() {
  if (AppState.useFirebase && AppState.db) {
    try {
      const snapshot = await AppState.db.collection('results')
        .orderBy('timestamp', 'desc')
        .limit(500)
        .get();
      return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data(), timestamp: doc.data().timestamp?.toDate?.()?.toISOString() || new Date().toISOString() }));
    } catch (e) {
      console.error('Lỗi đọc Firestore:', e);
      return [];
    }
  } else {
    return JSON.parse(localStorage.getItem('quiz_results') || '[]');
  }
}

// ====================================================
// LƯU VÀ ĐỌC DỮ LIỆU XEM LẠI BÀI LÀM
// ====================================================

// Lưu review: localStorage (luôn) + Firebase (nếu có)
async function saveReview(reviewKey, reviewData) {
  // Luôn lưu local để xem ngay
  try {
    localStorage.setItem(reviewKey, JSON.stringify(reviewData));
  } catch(e) {}

  // Lưu lên Firebase để xem từ bất kỳ thiết bị nào
  if (AppState.useFirebase && AppState.db) {
    try {
      // Dùng reviewKey làm document ID (an toàn hơn)
      const safeKey = reviewKey.replace(/[^a-zA-Z0-9_]/g, '_');
      // Tách questions và answers riêng để tránh vượt giới hạn 1MB
      // Lưu metadata vào 'reviews', questions vào 'review_questions'
      const meta = {
        studentName: reviewData.studentName,
        studentClass: reviewData.studentClass,
        score: reviewData.score,
        correct: reviewData.correct,
        total: reviewData.total,
        timeTaken: reviewData.timeTaken,
        topicName: reviewData.topicName,
        level: reviewData.level || 'tb',
        savedAt: firebase.firestore.FieldValue.serverTimestamp(),
        answers: reviewData.answers,
        // Lưu câu hỏi (không có imageUrl để tiết kiệm space)
        questions: reviewData.questions.map(q => ({
          text: q.text,
          options: q.options,
          correct: q.correct,
          explanation: q.explanation || '',
        })),
      };
      await AppState.db.collection('reviews').doc(safeKey).set(meta);
    } catch(e) {
      console.warn('Không lưu được review lên Firebase:', e.message);
    }
  }
}

// Đọc review: thử local trước, nếu không có thì thử Firebase
async function fetchReview(studentName, studentClass) {
  const reviewKey = 'review_' + studentName + '_' + studentClass;
  // Thử local trước
  try {
    const local = localStorage.getItem(reviewKey);
    if (local) {
      const parsed = JSON.parse(local);
      if (parsed && parsed.questions) return parsed;
    }
  } catch(e) {}

  // Thử Firebase
  if (AppState.useFirebase && AppState.db) {
    try {
      const safeKey = reviewKey.replace(/[^a-zA-Z0-9_]/g, '_');
      const doc = await AppState.db.collection('reviews').doc(safeKey).get();
      if (doc.exists) {
        const data = doc.data();
        // Chuyển timestamp về string
        if (data.savedAt && data.savedAt.toDate) data.savedAt = data.savedAt.toDate().toISOString();
        // Lưu local để dùng sau
        try { localStorage.setItem(reviewKey, JSON.stringify(data)); } catch(e) {}
        return data;
      }
    } catch(e) {
      console.warn('Lỗi đọc review Firebase:', e.message);
    }
  }
  return null;
}

// Upload câu hỏi lên Firestore (legacy - dùng uploadQuestionSet thay thế)
async function uploadQuestions(questions) {
  if (AppState.useFirebase && AppState.db) {
    const batch = AppState.db.batch();
    questions.forEach(q => {
      const ref = AppState.db.collection('questions').doc();
      batch.set(ref, { ...q, createdAt: firebase.firestore.FieldValue.serverTimestamp() });
    });
    await batch.commit();
  } else {
    const allQ = JSON.parse(localStorage.getItem('quiz_questions_v2') || '{}');
    const setId = `legacy_${Date.now()}`;
    allQ[setId] = questions;
    localStorage.setItem('quiz_questions_v2', JSON.stringify(allQ));
  }
}

// Lấy câu hỏi theo chủ đề VÀ khu vực trình độ (TÁCH RIÊNG, không gộp chung)
// fetchQuestions chỉ dùng khi KHÔNG có setId (fallback câu mẫu)
// Khi đã có bộ đề upload, LUÔN dùng fetchQuestionsBySet(setId) — không gom chung
async function fetchQuestions(topic, level) {
  const lvId = level || AppState.selectedLevel || 'tb';

  // KHÔNG query Firebase gom tất cả cùng topic+level vì sẽ gộp nhiều bộ đề
  // Chỉ dùng localStorage câu mẫu hoặc dữ liệu cũ trước khi có hệ thống set

  // Thử localStorage cũ (trước khi có hệ thống set riêng biệt)
  const stored = JSON.parse(localStorage.getItem('quiz_questions') || '{}');
  if (stored[topic] && stored[topic].length > 0) return stored[topic];

  // Câu mẫu — RIÊNG BIỆT theo từng khu vực, không gộp chung
  return [];
}

// ====================================================
// HỆ THỐNG DANH HIỆU
// ====================================================
const RANK_SYSTEM = [
  {
    min: 0,   max: 4.9,
    tier: 'silver-gold',
    title: 'TÂN BINH ĐỘT KÍCH',
    icon: '🥈', cls: 'rank-silver', emoji: '🥈',
    tierLabel: 'Bạc / Vàng',
    privilege: 'Được thầy khen trước lớp vì đã vượt qua "mức liệt".',
    nextMsg: '📈 Đạt 5.0 để lên cấp CAO THỦ CASIO!',
  },
  {
    min: 5,   max: 6.4,
    tier: 'platinum',
    title: 'CAO THỦ CASIO',
    icon: '🏅', cls: 'rank-platinum', emoji: '🏅',
    tierLabel: 'Bạch Kim',
    privilege: 'Được tặng 1 sticker "Chiến binh" vào vở bài tập.',
    nextMsg: '📈 Đạt 6.5 để lên cấp CHIẾN BINH TINH NHUỆ!',
  },
  {
    min: 6.5, max: 7.9,
    tier: 'diamond',
    title: 'CHIẾN BINH TINH NHUỆ',
    icon: '💎', cls: 'rank-diamond', emoji: '💎',
    tierLabel: 'Kim Cương',
    privilege: 'Được quyền nhờ thầy giải đáp 1 câu khó bất kỳ.',
    nextMsg: '📈 Đạt 8.0 để lên cấp HUYỀN THOẠI TOÁN HỌC!',
  },
  {
    min: 8,   max: 8.9,
    tier: 'legend',
    title: 'HUYỀN THOẠI TOÁN HỌC',
    icon: '🔮', cls: 'rank-legend', emoji: '🔮',
    tierLabel: 'Huyền Thoại',
    privilege: 'Tên được in đậm, màu đỏ rực rỡ trên bảng xếp hạng.',
    nextMsg: '📈 Đạt 9.0 để lên cấp BẬC THẦY CHIẾN THUẬT!',
  },
  {
    min: 9,   max: 9.9,
    tier: 'grandmaster',
    title: 'BẬC THẦY CHIẾN THUẬT',
    icon: '👑', cls: 'rank-grandmaster', emoji: '👑',
    tierLabel: 'Đại Cao Thủ',
    privilege: 'Pháo hoa nổ tung trên Web + Tặng 1 cây bút bi xịn.',
    nextMsg: '📈 Đạt 10 điểm để trở thành TRÙM CUỐI MỸ QUÝ!',
  },
  {
    min: 10,  max: 10,
    tier: 'challenger',
    title: 'TRÙM CUỐI MỸ QUÝ',
    icon: '🔥', cls: 'rank-challenger', emoji: '🔥',
    tierLabel: 'Thách Đấu',
    privilege: 'Vinh danh trang chủ + "Phiếu miễn kiểm tra miệng".',
    nextMsg: '🏆 Em đã đạt đỉnh cao tuyệt đối! Thầy tự hào!',
  },
];

function getRank(score) {
  return RANK_SYSTEM.find(r => score >= r.min && score <= r.max) || RANK_SYSTEM[0];
}

// ====================================================
// HÌNH ẢNH ĐỘNG LỰC THEO CẤP ĐỘ ĐIỂM
// ====================================================
const MOTIVATION_IMAGES = [
  // score < 5 — đang xây nền tảng, cần cố gắng
  {
    min: 0, max: 4.9,
    src: 'https://images.unsplash.com/photo-1513258496099-48168024aec0?w=700&q=80',
    alt: 'Học sinh chăm chỉ học bài',
    quote: '💪 "Mỗi ngày cố gắng một chút — thành công đang chờ phía trước!"',
    sub: 'Đừng bỏ cuộc. Thầy tin em sẽ làm được! 🌱',
    cls: 'motiv-tb',
  },
  // 5–6.4 — đang tiến bộ
  {
    min: 5, max: 6.4,
    src: 'https://images.unsplash.com/photo-1503676260728-1c00da094a0b?w=700&q=80',
    alt: 'Học sinh tự tin học toán',
    quote: '📘 "Em đang tiến bộ rõ rệt — tiếp tục đi nào!"',
    sub: 'Kiên trì mỗi ngày, kết quả sẽ bứt phá! 🚀',
    cls: 'motiv-kha',
  },
  // 6.5–7.9 — chiến binh
  {
    min: 6.5, max: 7.9,
    src: 'https://images.unsplash.com/photo-1546410531-bb4caa6b424d?w=700&q=80',
    alt: 'Học sinh chiến thắng, tự hào',
    quote: '💎 "Em đang chinh phục những đỉnh cao mới!"',
    sub: 'Thầy tự hào về sự nỗ lực của em. Vươn tới 8 điểm nào! 🏆',
    cls: 'motiv-tot',
  },
  // 8–8.9 — huyền thoại
  {
    min: 8, max: 8.9,
    src: 'https://images.unsplash.com/photo-1434030216411-0b793f4b4173?w=700&q=80',
    alt: 'Học sinh xuất sắc đứng trên đỉnh',
    quote: '🔮 "Em là huyền thoại của lớp học — thật đáng tự hào!"',
    sub: 'Chỉ một bước nữa thôi — đặt mục tiêu 9+ ngay hôm nay! 👑',
    cls: 'motiv-legend',
  },
  // 9–9.9 — đại cao thủ
  {
    min: 9, max: 9.9,
    src: 'https://images.unsplash.com/photo-1527736947477-2790e28f3443?w=700&q=80',
    alt: 'Chiến binh đứng trên đỉnh vinh quang',
    quote: '👑 "Em gần như hoàn hảo rồi — chỉ còn một bước nữa!"',
    sub: 'Thầy cực kỳ tự hào! Hãy chinh phục điểm 10 tuyệt đối! 🔥',
    cls: 'motiv-grandmaster',
  },
  // 10 — trùm cuối
  {
    min: 10, max: 10,
    src: 'https://images.unsplash.com/photo-1531482615713-2afd69097998?w=700&q=80',
    alt: 'Học sinh đạt điểm tuyệt đối, vinh quang',
    quote: '🔥 "TUYỆT VỜI! Em đã chinh phục đỉnh cao tuyệt đối!"',
    sub: 'Thầy vô cùng tự hào về em! Em là niềm cảm hứng của cả lớp! 🎊',
    cls: 'motiv-challenger',
  },
];

function renderMotivationImage(score) {
  const cfg = MOTIVATION_IMAGES.find(m => score >= m.min && score <= m.max) || MOTIVATION_IMAGES[0];
  return `
    <div class="motivation-img-block ${cfg.cls}">
      <div class="motivation-img-wrap">
        <img
          src="${cfg.src}"
          alt="${cfg.alt}"
          class="motivation-img"
          loading="lazy"
          onerror="this.parentElement.style.display='none'"
        />
        <div class="motivation-img-overlay"></div>
      </div>
      <div class="motivation-quote">${cfg.quote}</div>
      <div class="motivation-sub">${cfg.sub}</div>
      ${score < 10 ? `<div class="motivation-nextlevel">${RANK_SYSTEM.find(r => score >= r.min && score <= r.max)?.nextMsg || ''}</div>` : ''}
    </div>
  `;
}

function renderRankBadge(score) {
  const r = getRank(score);
  return `<span class="rank-badge ${r.cls}">${r.icon} ${r.title}</span>`;
}

// ====================================================
// LỜI CHÀO ĐỘNG VIÊN
// ====================================================
const WELCOME_MESSAGES = [
  'học hỏi không ngừng — chiến thắng đang chờ! 💪',
  'hôm nay giỏi hơn hôm qua là chiến thắng! 🚀',
  'mỗi câu đúng là một bước lên bục vinh quang! 🏆',
  'tập trung, nỗ lực — thành công sẽ đến! ⭐',
  'đừng bỏ cuộc — cao thủ luôn kiên trì! 🔥',
];

function showWelcomeBanner(name) {
  const msg = WELCOME_MESSAGES[Math.floor(Math.random() * WELCOME_MESSAGES.length)];
  const banner = document.createElement('div');
  banner.className = 'welcome-banner';
  banner.textContent = `Chào ${name}, chúc bạn ${msg}`;
  document.body.appendChild(banner);
  requestAnimationFrame(() => banner.classList.add('show'));
  setTimeout(() => {
    banner.classList.remove('show');
    setTimeout(() => banner.remove(), 500);
  }, 3800);
}

// ====================================================
// HIỆU ỨNG PHÁO HOA
// ====================================================
// ====================================================
// ÂM THANH (Web Audio API - không cần file ngoài)
// ====================================================
function playCorrectSound() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    // Vỗ tay: nhiều click noise ngắn liên tiếp
    const now = ctx.currentTime;
    for (let c = 0; c < 6; c++) {
      const bufSize = ctx.sampleRate * 0.04;
      const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < bufSize; i++) data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufSize * 0.3));
      const src = ctx.createBufferSource();
      src.buffer = buf;
      // Bộ lọc bandpass để nghe giống vỗ tay hơn
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 1200 + Math.random() * 800;
      filter.Q.value = 0.8;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.55, now + c * 0.08);
      gain.gain.exponentialRampToValueAtTime(0.001, now + c * 0.08 + 0.18);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      src.start(now + c * 0.08);
    }
  } catch(e) {}
}

function playWrongSound() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const now = ctx.currentTime;
    // Âm "tuột" đi xuống: oscillator glide from 400 → 100 Hz
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(380, now);
    osc.frequency.exponentialRampToValueAtTime(90, now + 0.55);
    gain.gain.setValueAtTime(0.35, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.6);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.65);
  } catch(e) {}
}

// ====================================================
// PHÁO HOA TOÀN MÀN HÌNH
// ====================================================
function launchFullscreenFireworks() {
  const colors = ['#fbbf24','#10b981','#3b82f6','#f472b6','#a78bfa','#34d399','#fb923c','#f43f5e','#06b6d4'];
  const W = window.innerWidth;
  const H = window.innerHeight;

  // 5 đợt bắn từ các vị trí ngẫu nhiên
  const bursts = [
    { x: W * 0.2, y: H * 0.3 },
    { x: W * 0.8, y: H * 0.25 },
    { x: W * 0.5, y: H * 0.2 },
    { x: W * 0.15, y: H * 0.6 },
    { x: W * 0.85, y: H * 0.55 },
  ];

  bursts.forEach((burst, bi) => {
    setTimeout(() => {
      for (let i = 0; i < 28; i++) {
        const p = document.createElement('div');
        p.className = 'firework-particle';
        const angle = (i / 28) * 360 + Math.random() * 10;
        const dist = 80 + Math.random() * 140;
        const dx = Math.cos(angle * Math.PI / 180) * dist;
        const dy = Math.sin(angle * Math.PI / 180) * dist;
        const size = 6 + Math.random() * 8;
        p.style.cssText = `
          left:${burst.x}px; top:${burst.y}px;
          width:${size}px; height:${size}px;
          background:${colors[(i + bi * 3) % colors.length]};
          --dx:${dx}px; --dy:${dy}px;
          animation-duration:${0.6 + Math.random() * 0.5}s;
          border-radius:${Math.random() > 0.5 ? '50%' : '2px'};
          position:fixed; z-index:9991;
        `;
        document.body.appendChild(p);
        setTimeout(() => p.remove(), 1200);
      }
    }, bi * 120);
  });
}



// ====================================================
// CẤU HÌNH 4 TRÌNH ĐỘ
// ====================================================
const LEVELS = {
  tb:  { id:'tb',  name:'Trung Bình', icon:'📗', color:'#6b7280', scoreRange:'Điểm 0–5',   badge:'slb-tb',  desc:'Ôn kiến thức cơ bản',    minScore: 0   },
  kha: { id:'kha', name:'Khá',        icon:'📘', color:'#3b82f6', scoreRange:'Điểm 5–6.5', badge:'slb-kha', desc:'Luyện dạng bài trung cấp', minScore: 5   },
  tot: { id:'tot', name:'Tốt',        icon:'📙', color:'#10b981', scoreRange:'Điểm 6.5–8', badge:'slb-tot', desc:'Chinh phục bài khó',        minScore: 6.5 },
  xs:  { id:'xs',  name:'Xuất Sắc',   icon:'📕', color:'#f59e0b', scoreRange:'Điểm 8–10',  badge:'slb-xs',  desc:'Thách thức đỉnh cao',       minScore: 8   },
};
const LEVEL_ORDER = ['tb','kha','tot','xs'];

// Rank metadata per level for display in tabs
const LEVEL_RANK_META = {
  tb:  { rankIcon:'🥈', rankShort:'Tân Binh / Casio',        rankRange:'0–6.4đ' },
  kha: { rankIcon:'💎', rankShort:'Chiến Binh Tinh Nhuệ',    rankRange:'6.5–7.9đ' },
  tot: { rankIcon:'🔮', rankShort:'Huyền Thoại',             rankRange:'8–8.9đ' },
  xs:  { rankIcon:'👑', rankShort:'Đại Cao Thủ / Thách Đấu', rankRange:'9–10đ' },
};

// ====================================================
// THÔNG ĐIỆP "LẦY LỘI" CỦA THẦY
// ====================================================
const TEACHER_MSGS_CORRECT = [
  'Chuẩn luôn! Thầy đoán em đã tra Casio trước rồi phải không 😏 Làm tiếp đi nào!',
  'Ôi trời, em làm đúng! Thầy tưởng câu này sẽ "cua đường" em rồi 😄 Giỏi thật!',
  'Xuất sắc! Nếu thi thật mà cũng làm vậy, bố mẹ em sẽ khóc vì vui đó 🌟',
  'Đúng rồi! Bí quyết: học thuộc dạng này là sang câu khác em cũng làm được luôn!',
  '🎯 Bắn trúng tim rồi! Thầy tự hào lắm, tiếp tục đi chiến binh ơi!',
  'Này, em làm đúng nhanh vậy là bí quyết gì? Chia sẻ với thầy đi! 😆',
  'Mẹo Casio bài này thầy để ở file PDF nhé, xem xong đảm bảo thành "trùm" lớp ngay 😎',
];
const TEACHER_MSGS_WRONG = [
  'Hú hồn chưa, câu này suýt nữa là em đúng rồi đó! Nhìn lại đáp án xem thầy chỉ điểm thêm nhé 👆',
  'Ối, trật rồi! Nhưng không sao — thầy cũng từng sai câu tương tự hồi học cấp 2 đó 😅',
  'Câu này "bẫy" lắm em ơi! 90% học sinh chọn sai y chang em. Xem kỹ lại để lần sau "né" nhé!',
  'Sai rồi nhưng mà thầy nhận ra em đang cố đúng hướng rồi! Chỉnh lại một chút là ra thôi!',
  '❌ Lần này chưa được, nhưng chiến binh không bao giờ bỏ cuộc! Xem đáp án và chinh phục câu sau!',
  'Kiểu này thầy đoán em chưa đọc kỹ đề phải không? Đọc lại đề trước, rồi nhìn đáp án sau nhé 👀',
  'Câu này tricky lắm! Mẹo nhỏ: loại trừ đáp án sai trước, còn lại là đúng. Nhớ áp dụng nhé!',
];

function getTeacherMsg(isCorrect) {
  const arr = isCorrect ? TEACHER_MSGS_CORRECT : TEACHER_MSGS_WRONG;
  return arr[Math.floor(Math.random() * arr.length)];
}

// ====================================================
// GIẢI THƯỞNG NỖ LỰC
// ====================================================
function checkEffortAwards(studentName, score) {
  const key = 'effort_' + studentName;
  let data = JSON.parse(localStorage.getItem(key) || '{}');
  const today = new Date().toDateString();
  const awards = [];

  // --- Giải Chiến Binh Bền Bỉ: làm bài đều đặn ---
  if (!data.dates) data.dates = [];
  if (!data.dates.includes(today)) data.dates.push(today);
  // Giữ 30 ngày gần nhất
  data.dates = data.dates.slice(-30);
  // Đếm streak (ngày liên tiếp)
  let streak = 1;
  for (let i = data.dates.length - 2; i >= 0; i--) {
    const d1 = new Date(data.dates[i + 1]);
    const d2 = new Date(data.dates[i]);
    const diff = (d1 - d2) / 86400000;
    if (diff <= 1.5) streak++;
    else break;
  }
  data.streak = streak;
  if (streak >= 3) {
    awards.push({
      type: 'streak',
      icon: '🔥',
      title: `Chiến Binh Bền Bỉ — ${streak} ngày liên tiếp!`,
      desc: 'Thầy thấy em đang siêu chăm chỉ rồi! Sự kiên trì này sẽ thắng tất cả! 💪',
    });
  }

  // --- Giải Tiến Bộ Vượt Bậc: điểm tăng so với lần trước ---
  const prevScore = data.lastScore;
  if (prevScore !== undefined && score > prevScore + 1) {
    awards.push({
      type: 'progress',
      icon: '📈',
      title: `Tiến Bộ Vượt Bậc! +${(score - prevScore).toFixed(1)} điểm!`,
      desc: `Lần trước ${prevScore} điểm, lần này ${score} điểm — Thầy đang vinh danh em ngay đây! 🎊`,
    });
  }
  data.lastScore = score;

  localStorage.setItem(key, JSON.stringify(data));
  return awards;
}


async function loadHonorBoard() {
  const board = document.getElementById('honorBoard');
  if (!board) return;

  const results = await fetchResults();
  // Lấy điểm cao nhất của mỗi học sinh
  const bestMap = {};
  results.forEach(r => {
    const key = r.studentName + '_' + r.studentClass;
    if (!bestMap[key] || r.score > bestMap[key].score ||
        (r.score === bestMap[key].score && r.timeTaken < bestMap[key].timeTaken)) {
      bestMap[key] = r;
    }
  });
  const top3 = Object.values(bestMap)
    .sort((a, b) => b.score - a.score || a.timeTaken - b.timeTaken)
    .slice(0, 3);

  if (top3.length === 0) {
    board.innerHTML = `<p style="text-align:center;color:var(--text-muted);padding:20px;">Chưa có dữ liệu. Hãy làm bài đầu tiên! 🎯</p>`;
    return;
  }

  // Thứ tự hiển thị: hạng 2 - hạng 1 - hạng 3 (podium style)
  const slots = [
    { rank: 1, data: top3[0], pos: 'gold',   icon: '🥇', effect: 1 },
    { rank: 2, data: top3[1], pos: 'silver', icon: '🥈', effect: 2 },
    { rank: 3, data: top3[2], pos: 'bronze', icon: '🥉', effect: 3 },
  ].filter(s => s.data);

  // Sắp xếp hiển thị theo podium: 2-1-3
  const displayOrder = [
    slots.find(s => s.rank === 2),
    slots.find(s => s.rank === 1),
    slots.find(s => s.rank === 3),
  ].filter(Boolean);

  board.innerHTML = `
    <div class="honor-podium">
      ${displayOrder.map(s => `
        <div class="honor-slot honor-${s.pos}" onclick="honorFirework(${s.effect}, '${s.data.studentName}')" title="Chạm để chúc mừng!">
          <div class="honor-crown">${s.icon}</div>
          <div class="honor-avatar">${s.data.studentName.charAt(0).toUpperCase()}</div>
          <div class="honor-name">${s.data.studentName}</div>
          <div class="honor-class">${s.data.studentClass}</div>
          <div class="honor-score">${s.data.score}<span>/10</span></div>
          <div class="honor-block">
            <div class="honor-rank-num">#${s.rank}</div>
          </div>
          <div class="honor-tap-hint">👆 Chạm!</div>
        </div>
      `).join('')}
    </div>
    <p class="honor-footer">✨ Chạm vào tên để tặng pháo hoa chúc mừng!</p>
  `;
}

// 3 hiệu ứng pháo hoa + âm thanh khác nhau cho từng hạng
function honorFirework(effect, name) {
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  const now = ctx.currentTime;

  if (effect === 1) {
    // 🥇 Hạng 1: Pháo hoa bùng nổ rực rỡ + kèn fanfare
    _firework_burst(100, ['#fbbf24','#fef08a','#f59e0b','#fff','#fde68a','#f43f5e']);
    // Âm fanfare kèn
    [[523,0],[659,0.15],[784,0.3],[1047,0.45]].forEach(([freq, t]) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'square';
      osc.frequency.value = freq;
      g.gain.setValueAtTime(0, now + t);
      g.gain.linearRampToValueAtTime(0.18, now + t + 0.05);
      g.gain.exponentialRampToValueAtTime(0.001, now + t + 0.35);
      osc.connect(g); g.connect(ctx.destination);
      osc.start(now + t); osc.stop(now + t + 0.4);
    });
    showToast(`🥇 Xuất sắc! Chúc mừng ${name} đứng đầu! 🎊`, 'success', 3000);
  }
  else if (effect === 2) {
    // 🥈 Hạng 2: Pháo hoa xoáy + âm chuông ngân
    _firework_spiral(60, ['#e2e8f0','#94a3b8','#cbd5e1','#7dd3fc','#38bdf8','#fff']);
    // Âm chuông trong
    [880, 1108, 1320].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      g.gain.setValueAtTime(0.2, now + i * 0.18);
      g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.18 + 1.2);
      osc.connect(g); g.connect(ctx.destination);
      osc.start(now + i * 0.18); osc.stop(now + i * 0.18 + 1.3);
    });
    showToast(`🥈 Tuyệt vời! ${name} xếp hạng 2! 🌟`, 'success', 3000);
  }
  else {
    // 🥉 Hạng 3: Pháo hoa mưa sao + âm vui nhộn
    _firework_rain(80, ['#f97316','#fb923c','#fdba74','#10b981','#34d399','#a78bfa']);
    // Âm vui nhộn bouncy
    [392, 494, 587, 698, 784].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.value = freq;
      g.gain.setValueAtTime(0.15, now + i * 0.1);
      g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.1 + 0.25);
      osc.connect(g); g.connect(ctx.destination);
      osc.start(now + i * 0.1); osc.stop(now + i * 0.1 + 0.3);
    });
    showToast(`🥉 Giỏi lắm! ${name} xếp hạng 3! 🎉`, 'success', 3000);
  }
}

// Hiệu ứng 1: Nổ bùng từ trung tâm (cho hạng 1)
function _firework_burst(count, colors) {
  const cx = window.innerWidth / 2, cy = window.innerHeight * 0.35;
  for (let i = 0; i < count; i++) {
    const p = document.createElement('div');
    p.className = 'firework-particle';
    const angle = (i / count) * 360 + Math.random() * 8;
    const dist = 60 + Math.random() * 180;
    const dx = Math.cos(angle * Math.PI / 180) * dist;
    const dy = Math.sin(angle * Math.PI / 180) * dist;
    const size = 5 + Math.random() * 9;
    p.style.cssText = `left:${cx}px;top:${cy}px;width:${size}px;height:${size}px;
      background:${colors[i % colors.length]};--dx:${dx}px;--dy:${dy}px;
      animation-duration:${0.7 + Math.random() * 0.6}s;
      border-radius:${Math.random() > 0.4 ? '50%' : '2px'};position:fixed;z-index:9991;`;
    document.body.appendChild(p);
    setTimeout(() => p.remove(), 1400);
  }
  // Thêm 3 đợt nổ nữa ở các góc
  [[0.2,0.25],[0.8,0.25],[0.5,0.15]].forEach(([rx,ry], bi) => {
    setTimeout(() => {
      const bx = window.innerWidth*rx, by = window.innerHeight*ry;
      for (let i = 0; i < 30; i++) {
        const p = document.createElement('div');
        p.className = 'firework-particle';
        const angle = Math.random() * 360;
        const dist = 40 + Math.random() * 120;
        p.style.cssText = `left:${bx}px;top:${by}px;width:${4+Math.random()*7}px;height:${4+Math.random()*7}px;
          background:${colors[i%colors.length]};--dx:${Math.cos(angle*Math.PI/180)*dist}px;
          --dy:${Math.sin(angle*Math.PI/180)*dist}px;animation-duration:${0.6+Math.random()*0.5}s;
          border-radius:50%;position:fixed;z-index:9991;`;
        document.body.appendChild(p);
        setTimeout(() => p.remove(), 1200);
      }
    }, 150 + bi * 120);
  });
}

// Hiệu ứng 2: Xoáy ốc (cho hạng 2)
function _firework_spiral(count, colors) {
  const cx = window.innerWidth / 2, cy = window.innerHeight * 0.4;
  for (let i = 0; i < count; i++) {
    setTimeout(() => {
      const p = document.createElement('div');
      p.className = 'firework-particle';
      const angle = (i / count) * 720; // 2 vòng xoáy
      const dist = 30 + (i / count) * 160;
      const dx = Math.cos(angle * Math.PI / 180) * dist;
      const dy = Math.sin(angle * Math.PI / 180) * dist - 80;
      const size = 4 + Math.random() * 7;
      p.style.cssText = `left:${cx}px;top:${cy}px;width:${size}px;height:${size}px;
        background:${colors[i%colors.length]};--dx:${dx}px;--dy:${dy}px;
        animation-duration:${0.8+Math.random()*0.5}s;
        border-radius:50%;position:fixed;z-index:9991;`;
      document.body.appendChild(p);
      setTimeout(() => p.remove(), 1500);
    }, i * 12);
  }
}

// Hiệu ứng 3: Mưa sao từ trên xuống (cho hạng 3)
function _firework_rain(count, colors) {
  for (let i = 0; i < count; i++) {
    setTimeout(() => {
      const p = document.createElement('div');
      p.className = 'firework-particle';
      const x = Math.random() * window.innerWidth;
      const dy = 80 + Math.random() * 200;
      const dx = (Math.random() - 0.5) * 80;
      const size = 4 + Math.random() * 8;
      p.style.cssText = `left:${x}px;top:${-10}px;width:${size}px;height:${size}px;
        background:${colors[i%colors.length]};--dx:${dx}px;--dy:${dy}px;
        animation-duration:${0.6+Math.random()*0.7}s;
        border-radius:${Math.random()>0.5?'50%':'2px'};position:fixed;z-index:9991;`;
      document.body.appendChild(p);
      setTimeout(() => p.remove(), 1400);
    }, i * 15);
  }
}


function renderStudyProgress(answered, total) {
  const pct = total > 0 ? Math.round(answered / total * 100) : 0;
  return `
    <div class="study-progress-wrap">
      <div class="study-progress-label">
        <span>📖 Tiến trình làm bài</span>
        <span>${answered} / ${total} câu &nbsp;·&nbsp; <strong>${pct}%</strong></span>
      </div>
      <div class="study-progress-bar-outer">
        <div class="study-progress-bar-inner" style="width:${pct}%"></div>
      </div>
    </div>
  `;
}


function showToast(message, type = 'info', duration = 3000) {
  const container = document.getElementById('toastContainer');
  if (!container) return;

  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;

  const icons = { success: '✅', error: '❌', warning: '⚠️', info: 'ℹ️' };
  toast.innerHTML = `<span>${icons[type] || 'ℹ️'}</span> ${message}`;

  container.appendChild(toast);

  // Animate in
  requestAnimationFrame(() => toast.classList.add('show'));

  // Auto remove
  setTimeout(() => {
    toast.classList.remove('show');
    setTimeout(() => toast.remove(), 400);
  }, duration);
}

// ====================================================
// TRANG CHỦ - RENDER GIAO DIỆN
// ====================================================
function renderHome() {
  const app = document.getElementById('app');
  if (!app) return;

  app.innerHTML = `
    <!-- KHO BÀI TẬP TƯƠNG TÁC (.HTML) — CHỈ 2 KHU TOÁN 7 & TOÁN 9 -->
    <section class="ws-hero-card">
      <div class="ws-hero-glyphs" aria-hidden="true">
        <span class="g1">π</span>
        <span class="g2">△</span>
        <span class="g3">√</span>
        <span class="g4">∑</span>
      </div>
      <div class="ws-hero-content">
        <div class="ws-hero-badge">⚡ Phòng luyện đề tương tác • Bật / tắt theo giờ</div>
        <h1 class="ws-hero-title">Kho Bài Tập Toán 7 &amp; Toán 9</h1>
        <p class="ws-hero-sub">Chọn đúng khối của em! Hễ thầy bật mở đề, nút <strong>Mở làm bài</strong> sẽ sáng lên ngay để các em vào làm bài.</p>
      </div>
      <div class="ws-summary-pill" id="wsSummaryPill">Đang tải danh sách...</div>
    </section>

    <div id="worksheetLibrary">
      <div class="ws-empty-box">
        <div class="spinner" style="margin:0 auto 10px;"></div>
        <p>Đang tải danh sách bài tập...</p>
      </div>
    </div>
  `;

  setTimeout(() => {
    loadWorksheetLibrary();
  }, 200);
}

// Khi học sinh đổi select trình độ
function onLevelSelectChange() {
  const val = document.getElementById('studentLevel').value;
  if (val) switchLevel(val);
}

// Chuyển tab level
function switchLevel(lvId) {
  const lv = LEVELS[lvId];
  if (!lv) return;

  // Kiểm tra học sinh đã nhập tên chưa
  const nameInput = document.getElementById('studentName');
  const name = nameInput ? nameInput.value.trim() : '';

  // Sync select
  const sel = document.getElementById('studentLevel');
  if (sel) sel.value = lvId;

  // Highlight tab
  document.querySelectorAll('.level-tab').forEach(t => {
    t.classList.toggle('active', t.dataset.level === lvId);
  });

  AppState.selectedLevel = lvId;

  // Update lock icons — học sinh chỉ được vào đúng trình độ của mình
  updateLockIcons(lvId);

  // Show/hide level motivate banners
  const tbBanner = document.getElementById('tbMotivateBanner');
  if (tbBanner) tbBanner.style.display = (lvId === 'tb') ? '' : 'none';
  const khaBanner = document.getElementById('khaMotivateBanner');
  if (khaBanner) khaBanner.style.display = (lvId === 'kha') ? '' : 'none';
  const totBanner = document.getElementById('totMotivateBanner');
  if (totBanner) totBanner.style.display = (lvId === 'tot') ? '' : 'none';
  const xsBanner = document.getElementById('xsMotivateBanner');
  if (xsBanner) xsBanner.style.display = (lvId === 'xs') ? '' : 'none';

  // Hiển thị bộ đề của khu vực đó
  renderLevelSets(lvId);
}

function updateLockIcons(selectedLvId) {
  LEVEL_ORDER.forEach(id => {
    const el = document.getElementById('lvLock_' + id);
    if (!el) return;
    el.textContent = id === selectedLvId ? '✅' : '🔒';
  });
}

// ====================================================
// RENDER TẤT CẢ 4 KHU VỰC — mỗi khu vực 1 card đẹp
// ====================================================
const LEVEL_META = {
  tb: {
    grad:    'linear-gradient(135deg,#64748b 0%,#94a3b8 100%)',
    gradDark:'linear-gradient(135deg,#475569 0%,#64748b 100%)',
    glow:    'rgba(100,116,139,0.35)',
    accent:  '#64748b',
    emoji:   '📗',
    rankIcon:'🥈',
    rankName:'TÂN BINH CASIO',
    reward:  'Sticker "Chiến binh" dán vào vở bài tập',
    tips:    ['Ôn lại công thức cơ bản mỗi ngày 15 phút','Làm đúng 70% → em đã sẵn sàng lên Khá!','Đừng bỏ câu nào — cú may cũng tính điểm 😄'],
    quote:   '"Mỗi câu đúng hôm nay là một bước lên bục vinh quang ngày mai!"',
    next:    'Khá',
    nextIcon:'📘',
    nextScore:'5.0+',
    steps:   ['🥈 Tân Binh','🏅 Bạch Kim','💎 Kim Cương','🔮 Huyền Thoại','👑 Đại Cao Thủ','🔥 Thách Đấu'],
    currentStep: 0,
  },
  kha: {
    grad:    'linear-gradient(135deg,#2563eb 0%,#7c3aed 100%)',
    gradDark:'linear-gradient(135deg,#1d4ed8 0%,#6d28d9 100%)',
    glow:    'rgba(99,102,241,0.4)',
    accent:  '#6366f1',
    emoji:   '📘',
    rankIcon:'🏅',
    rankName:'CAO THỦ CASIO',
    reward:  'Tặng sticker "Chiến binh" + được nhờ thầy giải 1 câu khó',
    tips:    ['Luyện phương trình bậc 2, tam giác đồng dạng','Tập làm bài trong thời gian quy định','Sai câu nào → đọc giải thích ngay, đừng bỏ qua!'],
    quote:   '"Khá rồi nhưng đừng dừng ở đây — đỉnh cao còn ở phía trước!"',
    next:    'Tốt',
    nextIcon:'📙',
    nextScore:'6.5+',
    steps:   ['🥈 TB','🏅 Bạch Kim','💎 Kim Cương','🔮 Huyền Thoại','👑 Đại Cao Thủ','🔥 Thách Đấu'],
    currentStep: 1,
  },
  tot: {
    grad:    'linear-gradient(135deg,#059669 0%,#0891b2 100%)',
    gradDark:'linear-gradient(135deg,#047857 0%,#0e7490 100%)',
    glow:    'rgba(16,185,129,0.4)',
    accent:  '#10b981',
    emoji:   '📙',
    rankIcon:'💎',
    rankName:'CHIẾN BINH TINH NHUỆ',
    reward:  'Tên in đậm màu đỏ rực rỡ trên bảng xếp hạng toàn trường!',
    tips:    ['Chinh phục bài toán tổng hợp kết hợp nhiều chương','Rèn kỹ năng vẽ hình, phân tích hình học phức tạp','Người giỏi học từ cái sai — đọc kỹ giải thích nhé!'],
    quote:   '"Người giỏi không phải người không sai — mà là người học từ cái sai!"',
    next:    'Xuất Sắc',
    nextIcon:'📕',
    nextScore:'8.0+',
    steps:   ['🥈 TB','🏅 KHÁ','💎 Tốt','🔮 Huyền Thoại','👑 Đại Cao Thủ','🔥 Thách Đấu'],
    currentStep: 2,
  },
  xs: {
    grad:    'linear-gradient(135deg,#d97706 0%,#dc2626 100%)',
    gradDark:'linear-gradient(135deg,#b45309 0%,#b91c1c 100%)',
    glow:    'rgba(239,68,68,0.4)',
    accent:  '#f59e0b',
    emoji:   '📕',
    rankIcon:'👑',
    rankName:'BẬC THẦY → 🔥 TRÙM CUỐI',
    reward:  'Pháo hoa + Phiếu miễn kiểm tra miệng + Vinh danh trang chủ!',
    tips:    ['Luyện câu "bẫy" — đề lớp 10 luôn có câu phân loại cực khó','Tập hoàn thành trong 2/3 thời gian để kiểm tra lại','Đạt 10 → Vinh danh trang chủ toàn trường biết tên em!'],
    quote:   '"Em đã ở đỉnh rồi — nhiệm vụ bây giờ là giữ vững và truyền cảm hứng!"',
    next:    'TRÙM CUỐI',
    nextIcon:'🔥',
    nextScore:'10 điểm',
    steps:   ['🥈 TB','🏅 KHÁ','💎 TỐT','📕 Xuất Sắc','🔥 TRÙM CUỐI MỸ QUÝ'],
    currentStep: 3,
  },
};

async function renderAllLevelZones() {
  const container = document.getElementById('allLevelZones');
  if (!container) return;

  container.innerHTML = '';

  for (const lvId of LEVEL_ORDER) {
    const lv   = LEVELS[lvId];
    const meta = LEVEL_META[lvId];

    // Tạo zone card
    const zone = document.createElement('div');
    zone.className = 'level-zone';
    zone.id = 'zone_' + lvId;

    // Progress bar cho các bước
    const stepsHtml = meta.steps.map((s, i) => {
      const done    = i < meta.currentStep;
      const current = i === meta.currentStep;
      return `<div class="lz-step ${done?'lz-step-done':''} ${current?'lz-step-current':''}">
        <div class="lz-step-dot">${done ? '✓' : (current ? meta.emoji : (i+1))}</div>
        <div class="lz-step-label">${s}</div>
        ${i < meta.steps.length-1 ? '<div class="lz-step-line"></div>' : ''}
      </div>`;
    }).join('');

    // Tips
    const tipsHtml = meta.tips.map(t =>
      `<div class="lz-tip"><span class="lz-tip-dot">▸</span>${t}</div>`
    ).join('');

    zone.innerHTML = `
      <!-- COMPACT SQUARE BANNER -->
      <div class="lz-sq-banner" style="--lz-grad:${meta.grad};--lz-glow:${meta.glow};--lz-accent:${meta.accent};">
        <!-- Nền động -->
        <div class="lz-sq-bg"></div>
        <div class="lz-sq-orb lz-sq-orb1"></div>
        <div class="lz-sq-orb lz-sq-orb2"></div>
        <div class="lz-sq-particles">
          ${[...Array(6)].map((_,i)=>`<span class="lz-sq-dot" style="--i:${i};"></span>`).join('')}
        </div>

        <!-- NỘI DUNG CHÍNH -->
        <div class="lz-sq-content">
          <!-- Trái: icon lớn + tên -->
          <div class="lz-sq-left">
            <div class="lz-sq-emoji">${meta.emoji}</div>
            <div class="lz-sq-zone-name">Khu Vực</div>
            <div class="lz-sq-zone-title">${lv.name.toUpperCase()}</div>
            <div class="lz-sq-score-pill">${lv.scoreRange}</div>
          </div>

          <!-- Phải: rank + thông tin -->
          <div class="lz-sq-right">
            <div class="lz-sq-rank-row">
              <span class="lz-sq-rank-icon">${meta.rankIcon}</span>
              <span class="lz-sq-rank-name">${meta.rankName}</span>
            </div>
            <div class="lz-sq-tips-label">💡 Bí quyết chinh phục</div>
            <div class="lz-sq-tips-list">
              ${meta.tips.map(t => `<div class="lz-sq-tip-item"><span class="lz-sq-tip-dot">▸</span>${t}</div>`).join('')}
            </div>
            <div class="lz-sq-next">
              ${meta.nextIcon} Lên <strong>${meta.next}</strong> khi đạt <strong>${meta.nextScore}</strong>
            </div>
          </div>
        </div>

        <!-- BƯỚC TIẾN CẤP (mini) -->
        <div class="lz-sq-steps">
          ${meta.steps.map((s,i) => `
            <div class="lz-sq-step ${i < meta.currentStep ? 'done' : ''} ${i === meta.currentStep ? 'current' : ''}">
              <div class="lz-sq-step-dot">${i < meta.currentStep ? '✓' : (i === meta.currentStep ? meta.rankIcon : '')}</div>
              <div class="lz-sq-step-lbl">${s.replace(/^[^\s]+ /,'')}</div>
            </div>
            ${i < meta.steps.length-1 ? '<div class="lz-sq-step-line"></div>' : ''}
          `).join('')}
        </div>
      </div>

      <!-- BỘ ĐỀ BÊN DƯỚI BANNER -->
      <div class="lz-sets" id="sets_${lvId}">
        <div style="display:flex;justify-content:center;padding:20px;"><div class="spinner"></div></div>
      </div>
    `;

    container.appendChild(zone);

    // Load bộ đề ngay cho zone này
    loadSetsForZone(lvId);
  }
}

async function loadSetsForZone(lvId) {
  const el = document.getElementById('sets_' + lvId);
  if (!el) return;
  const lv = LEVELS[lvId];
  const meta = LEVEL_META[lvId];

  let sets = [];
  try {
    if (AppState.useFirebase && AppState.db) {
      const snap = await AppState.db.collection('question_sets').where('level','==',lvId).get();
      sets = snap.docs.map(d => {
        const data = d.data();
        return { ...data, uploadedAt: data.uploadedAt?.toDate?.()?.toISOString?.() || data.uploadedAt || '' };
      }).sort((a,b) => b.uploadedAt.localeCompare(a.uploadedAt));
    } else {
      const stored = JSON.parse(localStorage.getItem('question_sets') || '{}');
      sets = Object.values(stored)
        .filter(s => (s.level||'tb') === lvId)
        .sort((a,b) => (b.uploadedAt||'').localeCompare(a.uploadedAt||''));
    }
  } catch(e) {
    try {
      if (AppState.useFirebase && AppState.db) {
        const snap2 = await AppState.db.collection('question_sets').get();
        sets = snap2.docs.map(d => {
          const data = d.data();
          return { ...data, uploadedAt: data.uploadedAt?.toDate?.()?.toISOString?.() || '' };
        }).filter(s => (s.level||'tb') === lvId);
      }
    } catch(e2) {
      const stored = JSON.parse(localStorage.getItem('question_sets') || '{}');
      sets = Object.values(stored).filter(s => (s.level||'tb') === lvId);
    }
  }

  sets = sets.filter(s => !s.locked);

  if (sets.length === 0) {
    el.innerHTML = `
      <div class="lz-empty">
        <div class="lz-empty-icon">📭</div>
        <div class="lz-empty-text">Thầy chưa upload đề cho khu vực <strong>${lv.name}</strong>.<br>Hãy quay lại sau nhé! 💪</div>
      </div>`;
    return;
  }

  window._levelSetsMap = window._levelSetsMap || {};

  let html = '<div class="lz-sets-grid">';
  sets.forEach(s => {
    window._levelSetsMap[s.setId] = s;
    const ts = TOPIC_STYLES[s.topic] || TOPIC_STYLES['tong-hop'];
    const uploadDate = s.uploadedAt ? new Date(s.uploadedAt).toLocaleDateString('vi-VN') : '';
    const safeId = encodeURIComponent(s.setId);
    html += `
      <div class="lz-set-card" data-setid="${safeId}" data-topic="${s.topic||'tong-hop'}" data-level="${lvId}"
           style="--lz-accent:${meta.accent};--lz-glow:${meta.glow};">
        <div class="lz-set-icon" style="background:${ts.grad};">${ts.glyph}</div>
        <div class="lz-set-body">
          <div class="lz-set-topic">${ts.icon} ${TOPIC_NAMES[s.topic]||'Tổng hợp'}</div>
          <div class="lz-set-name">${s.setName}</div>
          <div class="lz-set-meta">📝 ${s.count||'?'} câu${uploadDate ? ' · 📅 '+uploadDate : ''}</div>
        </div>
        <div class="lz-set-arrow">→</div>
      </div>`;
  });
  html += '</div>';
  el.innerHTML = html;

  el.querySelectorAll('.lz-set-card').forEach(card => {
    card.addEventListener('click', () => {
      const setId = decodeURIComponent(card.dataset.setid);
      const topic = card.dataset.topic;
      const level = card.dataset.level;
      selectSet(setId, topic, level);
    });
  });
}

async function renderLevelSets(lvId) {
  const area = document.getElementById('levelSetsArea');
  if (!area) return;
  const lv = LEVELS[lvId];

  // Học sinh chỉ thấy bộ đề của đúng trình độ mình
  area.innerHTML = `<div style="display:flex;justify-content:center;padding:20px;"><div class="spinner"></div></div>`;

  let sets = [];
  try {
    if (AppState.useFirebase && AppState.db) {
      // KHÔNG dùng orderBy để tránh lỗi composite index chưa tạo
      // Lọc level ở server, sort uploadedAt ở client
      const snap = await AppState.db.collection('question_sets')
        .where('level', '==', lvId)
        .get();
      sets = snap.docs.map(d => {
        const data = d.data();
        // Chuyển Firestore Timestamp → ISO string
        const uploadedAt = data.uploadedAt?.toDate?.()?.toISOString?.() || data.uploadedAt || '';
        return { ...data, uploadedAt };
      });
      // Sort mới nhất trước (client-side)
      sets.sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt));
      console.log(`✅ Firebase sets level=${lvId}:`, sets.length, sets.map(s => s.setName));
    } else {
      const stored = JSON.parse(localStorage.getItem('question_sets') || '{}');
      sets = Object.values(stored)
        .filter(s => (s.level || 'tb') === lvId)
        .sort((a,b) => (b.uploadedAt||'').localeCompare(a.uploadedAt||''));
      console.log(`✅ localStorage sets level=${lvId}:`, sets.length, sets.map(s => s.setName));
    }
  } catch(e) {
    console.error('❌ Lỗi tải danh sách bộ đề:', e.message || e);
    // Fallback 1: đọc tất cả question_sets không filter (tránh lỗi index)
    try {
      if (AppState.useFirebase && AppState.db) {
        const snap2 = await AppState.db.collection('question_sets').get();
        sets = snap2.docs.map(d => {
          const data = d.data();
          const uploadedAt = data.uploadedAt?.toDate?.()?.toISOString?.() || data.uploadedAt || '';
          return { ...data, uploadedAt };
        }).filter(s => (s.level || 'tb') === lvId);
        sets.sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt));
        console.log(`✅ Fallback Firebase sets:`, sets.length);
      }
    } catch(e2) {
      console.error('❌ Fallback Firebase cũng lỗi:', e2.message);
      // Fallback 2: dùng localStorage
      try {
        const stored = JSON.parse(localStorage.getItem('question_sets') || '{}');
        sets = Object.values(stored)
          .filter(s => (s.level || 'tb') === lvId)
          .sort((a,b) => (b.uploadedAt||'').localeCompare(a.uploadedAt||''));
        console.log(`✅ Fallback localStorage sets:`, sets.length);
      } catch(e3) { sets = []; }
    }
  }

  // Lọc thêm: bỏ bộ đề bị khoá
  sets = sets.filter(s => !s.locked);

  if (sets.length === 0) {
    area.innerHTML = `
      <div style="text-align:center;padding:48px 20px;">
        <div style="font-size:3rem;margin-bottom:14px;">📭</div>
        <div style="font-weight:700;font-size:1rem;color:var(--text);margin-bottom:8px;">
          ${lv.icon || ''} Khu vực ${lv.name || lvId}
        </div>
        <div style="font-size:0.88rem;color:var(--text-muted);">
          Thầy chưa upload đề thi cho khu vực này.<br>Hãy quay lại sau nhé! 💪
        </div>
      </div>`;
    return;
  }


  // Hiển thị TỪNG bộ đề riêng biệt — KHÔNG gom chung, dù cùng topic
  // Mỗi set là 1 card độc lập với setId riêng
  let html = `
    <div style="margin-bottom:16px;display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
      <span class="set-level-badge ${lv.badge}" style="font-size:0.85rem;padding:4px 14px;">${lv.icon} Khu vực ${lv.name}</span>
      <span style="font-size:0.82rem;color:var(--text-muted);">${lv.scoreRange} · ${lv.desc}</span>
      <span style="font-size:0.78rem;background:#f0fdf4;color:#166534;border:1px solid #86efac;padding:2px 10px;border-radius:20px;">
        📋 ${sets.length} bộ đề
      </span>
    </div>
    <div class="home-topics">`;

  // Lưu sets vào map toàn cục để lookup khi click (tránh lỗi escape trong onclick)
  window._levelSetsMap = window._levelSetsMap || {};
  sets.forEach(s => {
    window._levelSetsMap[s.setId] = s;
    const ts = TOPIC_STYLES[s.topic] || TOPIC_STYLES['tong-hop'];
    const uploadDate = s.uploadedAt ? new Date(s.uploadedAt).toLocaleDateString('vi-VN') : '';
    const safeSetId = encodeURIComponent(s.setId);
    html += `
      <div class="home-topic-card set-card-individual"
           data-setid="${safeSetId}"
           data-topic="${s.topic || 'tong-hop'}"
           data-level="${lvId}"
           style="--tgrad:${ts.grad};--tshadow:${ts.shadow};cursor:pointer;">
        <div class="htc-glyph">${ts.glyph}</div>
        <div class="htc-body">
          <div style="display:flex;align-items:center;gap:6px;margin-bottom:4px;">
            <span style="font-size:1.1rem;">${ts.icon}</span>
            <span style="font-size:0.65rem;background:rgba(255,255,255,0.25);padding:1px 7px;border-radius:10px;font-weight:700;letter-spacing:.04em;">
              ${(TOPIC_NAMES[s.topic]||s.topic||'Tổng hợp').toUpperCase()}
            </span>
          </div>
          <div class="htc-name" style="font-size:0.92rem;line-height:1.35;">${s.setName}</div>
          <div class="htc-desc" style="margin-top:4px;">
            📝 ${s.count||'?'} câu hỏi
            ${uploadDate ? `· 📅 ${uploadDate}` : ''}
          </div>
        </div>
        <div class="htc-footer">
          <span style="font-size:0.72rem;opacity:0.85;margin-bottom:4px;display:block;">Bấm để làm bài</span>
          <span class="htc-arrow">→</span>
        </div>
      </div>`;
  });

  html += `</div>`;
  area.innerHTML = html;

  // Gắn event listener sau khi render — dùng data-attribute để tránh lỗi escape
  area.querySelectorAll('.set-card-individual[data-setid]').forEach(card => {
    card.addEventListener('click', () => {
      const setId = decodeURIComponent(card.dataset.setid);
      const topic = card.dataset.topic;
      const level = card.dataset.level;
      console.log('🎯 Click set card:', setId, topic, level);
      selectSet(setId, topic, level);
    });
  });
}



// ====================================================
// TIỆN ÍCH ESCAPE HTML + KHO BÀI TẬP TƯƠNG TÁC (.HTML)
// ====================================================
function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const WorksheetState = {
  items: [],
  filterGrade: 'all',
  mobileGrade: (function() {
    try {
      const saved = localStorage.getItem('selected_grade_tab');
      if (saved === 'Toán 7' || saved === 'Toán 9') return saved;
    } catch (e) {}
    return 'Toán 7';
  })(),
  unsubscribeList: null,
  unsubscribeActive: null,
  activeId: null,
  activeMeta: null,
  tickTimer: null,
};

function selectMobileGrade(grade) {
  WorksheetState.mobileGrade = grade;
  try { localStorage.setItem('selected_grade_tab', grade); } catch (e) {}
  document.querySelectorAll('[data-mgrade-btn]').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.mgradeBtn === grade);
  });
  const grid = document.getElementById('wsZonesGrid');
  if (grid) {
    grid.dataset.activeGrade = grade === 'Toán 9' ? '9' : '7';
  }
}

function getTimestampMs(val) {
  if (!val) return null;
  if (typeof val.toMillis === 'function') return val.toMillis();
  if (typeof val === 'number') return val;
  if (val.seconds) return val.seconds * 1000;
  const parsed = Date.parse(val);
  return Number.isNaN(parsed) ? null : parsed;
}

function getWorksheetStatus(meta) {
  const isFlagOpen = !!(meta && meta.isOpen);
  const closeAtMs = getTimestampMs(meta && meta.closeAt);
  const now = Date.now();
  const expired = closeAtMs !== null && now >= closeAtMs;
  const open = isFlagOpen && !expired;
  const remainingMs = closeAtMs !== null ? Math.max(0, closeAtMs - now) : null;
  return { open, isFlagOpen, expired, closeAtMs, remainingMs };
}

function formatRemaining(ms) {
  if (ms === null || ms <= 0) return '00p 00s';
  const totalSec = Math.ceil(ms / 1000);
  const hours = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pad = n => String(n).padStart(2, '0');
  if (hours > 0) return `${hours}g ${pad(mins)}p ${pad(secs)}s`;
  return `${pad(mins)}p ${pad(secs)}s`;
}

function formatShortDate(val) {
  const ms = getTimestampMs(val);
  if (!ms) return '';
  return new Date(ms).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function ensureWorksheetTick() {
  if (WorksheetState.tickTimer) return;
  WorksheetState.tickTimer = setInterval(() => {
    // 1. Cập nhật đồng hồ đếm ngược trên danh sách
    let statusChanged = false;
    WorksheetState.items.forEach(item => {
      const card = document.querySelector(`[data-ws-card="${item.id}"]`);
      if (!card) return;
      const st = getWorksheetStatus(item);
      const wasOpen = card.dataset.wsOpen === '1';
      if (wasOpen !== st.open) {
        statusChanged = true;
      }
      const cd = card.querySelector('[data-ws-countdown]');
      if (cd && st.open && st.remainingMs !== null) {
        cd.textContent = '⏱ ' + formatRemaining(st.remainingMs);
      }
    });
    if (statusChanged) {
      renderWorksheetLibrary();
    }

    // 2. Nếu học sinh đang mở 1 bài có hẹn giờ và đã hết giờ -> tự đóng
    if (WorksheetState.activeId && WorksheetState.activeMeta) {
      const st = getWorksheetStatus(WorksheetState.activeMeta);
      const timerEl = document.getElementById('wsViewerTimer');
      if (!st.open) {
        closeWorksheet('⏰ Đã hết giờ làm bài. Thầy đã khóa đề này!');
      } else if (timerEl) {
        if (st.remainingMs !== null) {
          timerEl.style.display = '';
          timerEl.textContent = '⏱ Còn ' + formatRemaining(st.remainingMs);
        } else {
          timerEl.style.display = 'none';
        }
      }
    }
  }, 1000);
}

function loadWorksheetLibrary() {
  const el = document.getElementById('worksheetLibrary');
  const summaryEl = document.getElementById('wsSummaryPill');
  if (!el) return;

  if (!AppState.useFirebase || !AppState.db) {
    if (summaryEl) summaryEl.textContent = 'Chưa kết nối Firebase';
    el.innerHTML = `
      <div class="ws-empty-box">
        <div style="font-size:2rem;margin-bottom:8px;">⚠️</div>
        <p>Chưa kết nối được máy chủ Firebase. Vui lòng tải lại trang hoặc kiểm tra mạng.</p>
      </div>`;
    return;
  }

  if (WorksheetState.unsubscribeList) {
    WorksheetState.unsubscribeList();
    WorksheetState.unsubscribeList = null;
  }

  WorksheetState.unsubscribeList = AppState.db.collection('worksheets_meta').onSnapshot(
    snap => {
      const items = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      items.sort((a, b) => (getTimestampMs(b.uploadedAt) || 0) - (getTimestampMs(a.uploadedAt) || 0));
      WorksheetState.items = items;
      renderWorksheetLibrary();
      ensureWorksheetTick();
    },
    err => {
      console.error('Lỗi tải danh sách bài tập:', err);
      if (summaryEl) summaryEl.textContent = 'Lỗi tải dữ liệu';
      el.innerHTML = `
        <div class="ws-empty-box">
          <div style="font-size:2rem;margin-bottom:8px;">⚠️</div>
          <p>Không tải được danh sách bài tập (${escapeHtml(err.message)}).</p>
          <p style="font-size:0.8rem;margin-top:6px;">Nếu vừa cài đặt dự án, hãy kiểm tra đã dán <code>firestore.rules</code> lên Firebase Console chưa.</p>
        </div>`;
    }
  );
}

function setWorksheetGradeFilter(grade) {
  WorksheetState.filterGrade = grade;
  renderWorksheetLibrary();
}

function renderWorksheetZoneSection(grade, icon, zoneClass, items) {
  const openCount = items.filter(it => getWorksheetStatus(it).open).length;
  const countText = items.length === 0
    ? 'Chưa có đề'
    : `🟢 ${openCount} đang mở / ${items.length} đề`;

  const bodyHtml = items.length === 0
    ? `<div class="ws-zone-empty">Chưa có đề ${escapeHtml(grade)} nào.</div>`
    : `<div class="ws-zone-list">
        ${items.map(item => {
          const st = getWorksheetStatus(item);
          const safeId = escapeHtml(item.id);
          const safeTitle = escapeHtml(item.title || 'Bài tập');
          const statusPill = st.open
            ? `<span class="ws-status-pill open">🟢 Đang mở</span>`
            : `<span class="ws-status-pill closed">${st.expired ? '⏰ Hết giờ' : '🔒 Đang khóa'}</span>`;
          const btn = st.open
            ? `<button type="button" class="ws-open-btn open" data-ws-btn="${safeId}" onclick="openWorksheet('${safeId}')">▶ Mở làm bài</button>`
            : `<button type="button" class="ws-open-btn closed" disabled>🔒 Đang khóa</button>`;
          return `
            <div class="ws-card ${st.open ? 'is-open' : 'is-closed'}" data-ws-card="${safeId}" data-ws-open="${st.open ? '1' : '0'}">
              <div class="ws-card-top">
                <div class="ws-card-title">${safeTitle}</div>
                ${statusPill}
              </div>
              <div class="ws-card-meta">
                <span>${item.sizeKB ? `${item.sizeKB} KB` : 'Bài tương tác'}</span>
                <span>${escapeHtml(formatShortDate(item.uploadedAt))}</span>
              </div>
              ${btn}
            </div>
          `;
        }).join('')}
      </div>`;

  return `
    <section class="ws-zone-card ${zoneClass}">
      <div class="ws-zone-header">
        <div class="ws-zone-head-left">
          <div class="ws-zone-icon-box">${icon}</div>
          <div>
            <h2 class="ws-zone-title">${escapeHtml(grade)}</h2>
            <div class="ws-zone-count">${countText}</div>
          </div>
        </div>
      </div>
      ${bodyHtml}
    </section>
  `;
}

function renderWorksheetLibrary() {
  const el = document.getElementById('worksheetLibrary');
  const summaryEl = document.getElementById('wsSummaryPill');
  if (!el) return;

  const items7 = WorksheetState.items.filter(it => it.grade === 'Toán 7');
  const items9 = WorksheetState.items.filter(it => it.grade === 'Toán 9');
  const total = items7.length + items9.length;
  const openTotal = [...items7, ...items9].filter(it => getWorksheetStatus(it).open).length;

  if (summaryEl) {
    summaryEl.textContent = total === 0
      ? 'Chưa có bài tập'
      : `🟢 ${openTotal} đang mở / ${total} đề`;
  }

  const noticeHtml = total > 0 && openTotal === 0
    ? `<div class="ws-notice-wait">
        <span style="font-size:1.2rem;">⏳</span>
        <span>Hiện tại thầy đang <strong>khóa tất cả bài tập</strong>. Khi thầy thông báo bật mở, nút làm bài sẽ tự sáng lên ngay!</span>
      </div>`
    : '';

  const open7 = items7.filter(it => getWorksheetStatus(it).open).length;
  const open9 = items9.filter(it => getWorksheetStatus(it).open).length;
  const activeKey = WorksheetState.mobileGrade === 'Toán 9' ? '9' : '7';

  el.innerHTML = `
    ${noticeHtml}
    <div class="ws-mobile-switcher" role="tablist" aria-label="Chọn khối lớp">
      <button type="button" class="ws-mgrade-btn g7 ${activeKey === '7' ? 'active' : ''}" data-mgrade-btn="Toán 7" onclick="selectMobileGrade('Toán 7')">
        <span class="ws-mgrade-label">📐 Toán 7</span>
        <span class="ws-mgrade-badge">${items7.length === 0 ? '0' : `${open7}/${items7.length}`}</span>
      </button>
      <button type="button" class="ws-mgrade-btn g9 ${activeKey === '9' ? 'active' : ''}" data-mgrade-btn="Toán 9" onclick="selectMobileGrade('Toán 9')">
        <span class="ws-mgrade-label">📏 Toán 9</span>
        <span class="ws-mgrade-badge">${items9.length === 0 ? '0' : `${open9}/${items9.length}`}</span>
      </button>
    </div>
    <div class="ws-zones-grid" id="wsZonesGrid" data-active-grade="${activeKey}">
      ${renderWorksheetZoneSection('Toán 7', '📐', 'zone-7', items7)}
      ${renderWorksheetZoneSection('Toán 9', '📏', 'zone-9', items9)}
    </div>
  `;
}

async function openWorksheet(id) {
  if (!AppState.useFirebase || !AppState.db) {
    showToast('Chưa kết nối Firebase!', 'error');
    return;
  }
  const meta = WorksheetState.items.find(it => it.id === id);
  const st = getWorksheetStatus(meta);
  if (!meta || !st.open) {
    showToast('🔒 Bài tập này đang khóa hoặc đã hết giờ!', 'warning', 3000);
    renderWorksheetLibrary();
    return;
  }

  const btn = document.querySelector(`[data-ws-btn="${id}"]`);
  if (btn) {
    btn.disabled = true;
    btn.textContent = '⏳ Đang mở bài...';
  }

  try {
    const docSnap = await AppState.db.collection('worksheets_content').doc(id).get();
    if (!docSnap.exists) {
      showToast('Không tìm thấy nội dung bài tập này.', 'error');
      return;
    }
    const data = docSnap.data();
    if (!data || !data.htmlContent) {
      showToast('Nội dung bài tập bị trống.', 'error');
      return;
    }

    const viewer = document.getElementById('worksheetViewer');
    const titleEl = document.getElementById('wsViewerTitle');
    const timerEl = document.getElementById('wsViewerTimer');
    const frame = document.getElementById('worksheetFrame');
    if (!viewer || !frame) return;

    titleEl.textContent = meta.title || 'Bài tập';
    frame.srcdoc = enhanceWorksheetHtml(data.htmlContent);
    viewer.classList.add('active');
    viewer.setAttribute('aria-hidden', 'false');
    document.body.classList.add('ws-viewer-open');

    try {
      if (!history.state || !history.state.wsViewerOpen) {
        history.pushState({ wsViewerOpen: true }, '', location.href);
        _wsPushedHistory = true;
      }
    } catch (_) {}

    WorksheetState.activeId = id;
    WorksheetState.activeMeta = meta;
    if (timerEl) {
      if (st.remainingMs !== null) {
        timerEl.style.display = '';
        timerEl.textContent = '⏱ Còn ' + formatRemaining(st.remainingMs);
      } else {
        timerEl.style.display = 'none';
      }
    }

    // Lắng nghe trạng thái real-time: hễ thầy bấm Tắt là đóng ngay lập tức
    if (WorksheetState.unsubscribeActive) {
      WorksheetState.unsubscribeActive();
    }
    WorksheetState.unsubscribeActive = AppState.db.collection('worksheets_meta').doc(id).onSnapshot(
      mSnap => {
        if (!mSnap.exists) {
          closeWorksheet('🔒 Bài tập này đã được thầy gỡ xuống.');
          return;
        }
        const liveMeta = { id: mSnap.id, ...mSnap.data() };
        WorksheetState.activeMeta = liveMeta;
        const liveSt = getWorksheetStatus(liveMeta);
        if (!liveSt.open) {
          closeWorksheet(liveSt.expired
            ? '⏰ Đã hết giờ làm bài. Thầy đã khóa đề này!'
            : '🔒 Thầy vừa khóa bài tập này!');
        }
      },
      () => {}
    );
  } catch (err) {
    console.error('Lỗi mở bài tập:', err);
    if (err.code === 'permission-denied') {
      showToast('🔒 Bài tập này đang khóa hoặc đã hết giờ mở!', 'warning', 3500);
    } else {
      showToast('Lỗi mở bài tập: ' + err.message, 'error', 3500);
    }
  } finally {
    if (btn && !WorksheetState.activeId) {
      btn.disabled = false;
      btn.textContent = '▶ Mở làm bài';
    } else if (btn) {
      btn.disabled = false;
      btn.textContent = '▶ Mở làm bài';
    }
  }
}

async function reloadActiveWorksheet() {
  if (!WorksheetState.activeId) return;
  const id = WorksheetState.activeId;
  try {
    const docSnap = await AppState.db.collection('worksheets_content').doc(id).get();
    if (!docSnap.exists) {
      closeWorksheet('🔒 Bài tập không còn khả dụng.');
      return;
    }
    const frame = document.getElementById('worksheetFrame');
    if (frame) frame.srcdoc = enhanceWorksheetHtml(docSnap.data().htmlContent || '');
    showToast('↻ Đã tải lại bài tập từ đầu.', 'info', 2000);
  } catch (err) {
    if (err.code === 'permission-denied') {
      closeWorksheet('🔒 Thầy đã khóa bài tập này hoặc đã hết giờ!');
    } else {
      showToast('Lỗi tải lại: ' + err.message, 'error');
    }
  }
}

const WORKSHEET_VIBRANT_CSS = `
<style id="agy-vibrant-ws">
  body {
    background:
      radial-gradient(ellipse 65% 50% at 8% 8%, rgba(56, 189, 248, 0.34), transparent 60%),
      radial-gradient(ellipse 60% 48% at 92% 10%, rgba(168, 85, 247, 0.28), transparent 60%),
      radial-gradient(ellipse 55% 45% at 15% 88%, rgba(16, 185, 129, 0.28), transparent 60%),
      radial-gradient(ellipse 55% 45% at 88% 86%, rgba(251, 146, 60, 0.24), transparent 60%),
      linear-gradient(145deg, #1e293b 0%, #1e3a8a 42%, #312e81 74%, #115e59 100%) !important;
    background-attachment: fixed !important;
  }

  /* 1. Khung bảng chấm & giải thích nhanh */
  #notebookPanel {
    border: 2px solid #fbbf24 !important;
    border-radius: 22px !important;
    box-shadow: 0 12px 28px rgba(245, 158, 11, 0.18), 0 3px 8px rgba(15, 23, 42, 0.05) !important;
  }
  #notebookPanel > div:first-child {
    background: linear-gradient(115deg, #f59e0b 0%, #f97316 58%, #ec4899 100%) !important;
    border-bottom: none !important;
    padding: 9px 14px !important;
  }
  #notebookTitle {
    color: #ffffff !important;
    text-shadow: 0 1px 4px rgba(15, 23, 42, 0.22) !important;
    font-weight: 800 !important;
  }
  #notebookIcon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 24px;
    height: 24px;
    border-radius: 8px;
    background: rgba(255, 255, 255, 0.26);
  }
  #notebookStatus {
    background: #ffffff !important;
    color: #0f172a !important;
    box-shadow: 0 2px 6px rgba(15, 23, 42, 0.14) !important;
    font-weight: 800 !important;
  }
  #notebookStatus.bg-emerald-100 {
    background: #dcfce7 !important;
    color: #166534 !important;
  }
  #notebookStatus.bg-rose-100 {
    background: #ffe4e6 !important;
    color: #9f1239 !important;
  }
  #notebookStatus.bg-indigo-100 {
    background: #e0e7ff !important;
    color: #3730a3 !important;
  }
  .notebook {
    background-color: #fffdf5 !important;
    background-image: linear-gradient(to bottom, transparent 31px, #dbeafe 32px) !important;
    border-left: 5px double #f43f5e !important;
  }

  /* 2. Thẻ câu hỏi chính */
  main > section {
    border: 2px solid #c7d2fe !important;
    border-radius: 24px !important;
    box-shadow: 0 14px 34px rgba(79, 70, 229, 0.16), 0 4px 10px rgba(15, 23, 42, 0.05) !important;
    background: rgba(255, 255, 255, 0.98) !important;
  }
  main > section > div:first-child {
    height: 6px !important;
    background: linear-gradient(90deg, #06b6d4 0%, #3b82f6 25%, #6366f1 50%, #a855f7 72%, #ec4899 88%, #f59e0b 100%) !important;
  }
  #probTag {
    background: linear-gradient(135deg, #4f46e5 0%, #7c3aed 100%) !important;
    color: #ffffff !important;
    box-shadow: 0 3px 8px rgba(79, 70, 229, 0.30) !important;
    border-radius: 999px !important;
    padding: 3px 10px !important;
  }
  #probPoints {
    background: linear-gradient(135deg, #fef3c7 0%, #fde68a 100%) !important;
    border: 1.5px solid #f59e0b !important;
    color: #92400e !important;
    font-weight: 800 !important;
  }
  #probTopic {
    background: linear-gradient(135deg, #ccfbf1 0%, #d1fae5 100%) !important;
    border: 1px solid #14b8a6 !important;
    color: #0f766e !important;
    font-weight: 700 !important;
  }
  #levelBadge {
    background: linear-gradient(135deg, #dbeafe 0%, #e0e7ff 100%) !important;
    border: 1.5px solid #6366f1 !important;
    color: #3730a3 !important;
    font-weight: 800 !important;
  }
  #probStem {
    background: linear-gradient(135deg, #eef2ff 0%, #e0f2fe 55%, #fae8ff 100%) !important;
    border: 2px solid #818cf8 !important;
    border-radius: 16px !important;
    color: #0f172a !important;
    padding: 12px 14px !important;
    box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.85), 0 4px 12px rgba(99, 102, 241, 0.10) !important;
  }
  #probDiagramWrap {
    border: 2px solid #93c5fd !important;
    box-shadow: 0 4px 12px rgba(59, 130, 246, 0.12) !important;
  }

  /* 3. Các nút đáp án A / B / C / D nổi bật riêng màu (như Kahoot/Quizizz) */
  #interactivePanel .mcq-opt-btn {
    border-radius: 16px !important;
    padding: 10px 12px !important;
    box-shadow: 0 3px 10px rgba(15, 23, 42, 0.06) !important;
    transition: transform 0.14s ease, box-shadow 0.14s ease, filter 0.14s ease !important;
  }
  #interactivePanel .mcq-opt-btn:hover {
    transform: translateY(-2px) !important;
    filter: brightness(0.98) !important;
  }
  #interactivePanel .mcq-opt-btn > span:first-child {
    width: 30px !important;
    height: 30px !important;
    border-radius: 10px !important;
    font-size: 0.82rem !important;
    box-shadow: 0 2px 6px rgba(15, 23, 42, 0.18) !important;
  }

  /* Màu mặc định từng đáp án khi chưa chấm đúng/sai/đang chọn */
  #interactivePanel .mcq-opt-btn[data-mcq-key="A"]:not(.border-emerald-500):not(.border-rose-400):not(.border-indigo-500) {
    background: linear-gradient(135deg, #eff6ff 0%, #dbeafe 100%) !important;
    border-color: #60a5fa !important;
  }
  #interactivePanel .mcq-opt-btn[data-mcq-key="A"]:not(.border-emerald-500):not(.border-rose-400):not(.border-indigo-500) > span:first-child {
    background: linear-gradient(135deg, #3b82f6, #1d4ed8) !important;
    color: #ffffff !important;
  }

  #interactivePanel .mcq-opt-btn[data-mcq-key="B"]:not(.border-emerald-500):not(.border-rose-400):not(.border-indigo-500) {
    background: linear-gradient(135deg, #ecfdf5 0%, #d1fae5 100%) !important;
    border-color: #34d399 !important;
  }
  #interactivePanel .mcq-opt-btn[data-mcq-key="B"]:not(.border-emerald-500):not(.border-rose-400):not(.border-indigo-500) > span:first-child {
    background: linear-gradient(135deg, #10b981, #047857) !important;
    color: #ffffff !important;
  }

  #interactivePanel .mcq-opt-btn[data-mcq-key="C"]:not(.border-emerald-500):not(.border-rose-400):not(.border-indigo-500) {
    background: linear-gradient(135deg, #fffbeb 0%, #fef3c7 100%) !important;
    border-color: #fbbf24 !important;
  }
  #interactivePanel .mcq-opt-btn[data-mcq-key="C"]:not(.border-emerald-500):not(.border-rose-400):not(.border-indigo-500) > span:first-child {
    background: linear-gradient(135deg, #f59e0b, #d97706) !important;
    color: #ffffff !important;
  }

  #interactivePanel .mcq-opt-btn[data-mcq-key="D"]:not(.border-emerald-500):not(.border-rose-400):not(.border-indigo-500) {
    background: linear-gradient(135deg, #fdf2f8 0%, #fce7f3 100%) !important;
    border-color: #f472b6 !important;
  }
  #interactivePanel .mcq-opt-btn[data-mcq-key="D"]:not(.border-emerald-500):not(.border-rose-400):not(.border-indigo-500) > span:first-child {
    background: linear-gradient(135deg, #ec4899, #be185d) !important;
    color: #ffffff !important;
  }

  /* Trạng thái ĐÚNG / SAI / ĐANG CHỌN THI THỬ */
  #interactivePanel .mcq-opt-btn.border-emerald-500 {
    background: linear-gradient(135deg, #dcfce7 0%, #a7f3d0 100%) !important;
    border-color: #059669 !important;
    box-shadow: 0 6px 16px rgba(16, 185, 129, 0.30) !important;
  }
  #interactivePanel .mcq-opt-btn.border-rose-400 {
    background: linear-gradient(135deg, #ffe4e6 0%, #fecdd3 100%) !important;
    border-color: #e11d48 !important;
    box-shadow: 0 6px 16px rgba(244, 63, 94, 0.28) !important;
  }
  #interactivePanel .mcq-opt-btn.border-indigo-500 {
    background: linear-gradient(135deg, #e0e7ff 0%, #c7d2fe 100%) !important;
    border-color: #4f46e5 !important;
    box-shadow: 0 6px 16px rgba(79, 70, 229, 0.26) !important;
  }

  /* Nút tiếp theo & ô điền khuyết */
  #btnMcqNextInline,
  #btnSwitchToEssay,
  #btnEssayNextAfterFill,
  #btnNextProb {
    background: linear-gradient(135deg, #4f46e5 0%, #7c3aed 55%, #ec4899 100%) !important;
    box-shadow: 0 4px 14px rgba(124, 58, 237, 0.35) !important;
    border: none !important;
    color: #ffffff !important;
  }
  .blank-input:not(.ok):not(.err) {
    border-color: #818cf8 !important;
    background: #eef2ff !important;
  }

  /* Thanh điều hướng dưới cùng */
  footer {
    border-top: 3px solid transparent !important;
    border-image: linear-gradient(90deg, #10b981, #3b82f6, #6366f1, #ec4899, #f59e0b) 1 !important;
    box-shadow: 0 -6px 20px rgba(79, 70, 229, 0.10) !important;
  }
  #problemNav .prob-pill.bg-gradient-to-r {
    background: linear-gradient(135deg, #4f46e5, #ec4899) !important;
    box-shadow: 0 2px 8px rgba(124, 58, 237, 0.32) !important;
  }

  /* =====================================================
     CO GIÃN TỰ ĐỘNG VỪA KHÍT MỌI MÀN HÌNH (clamp + dvh)
     ===================================================== */
  html, body {
    width: 100% !important;
    max-width: 100vw !important;
    overflow-x: hidden !important;
    margin: 0 !important;
  }
  body {
    min-height: 100dvh !important;
    display: flex !important;
    flex-direction: column !important;
  }
  html body main {
    width: 100% !important;
    max-width: min(100%, 760px) !important;
    flex: 0 0 auto !important;
    display: flex !important;
    flex-direction: column !important;
    gap: clamp(6px, 1.2dvh, 12px) !important;
    margin: 0 auto !important;
    box-sizing: border-box !important;
  }
  html body main > * {
    margin-top: 0 !important;
    margin-bottom: 0 !important;
  }

  /* Bảng chấm & giải thích: bám đỉnh, chiều cao co giãn mượt theo dvh */
  html body #notebookPanel {
    flex: 0 0 auto !important;
    position: sticky !important;
    top: 0 !important;
    z-index: 20 !important;
    box-shadow: 0 6px 18px rgba(15, 23, 42, 0.16) !important;
  }
  html body #notebookTitle {
    font-size: clamp(13px, 3.4vw, 15.5px) !important;
    line-height: 1.25 !important;
  }
  html body #notebookStatus {
    font-size: clamp(11px, 2.8vw, 12.5px) !important;
    padding: 3px 10px !important;
  }
  html body #notebookBody {
    height: clamp(115px, 22dvh, 230px) !important;
    min-height: 0 !important;
    max-height: none !important;
    padding: clamp(8px, 1.4dvh, 12px) clamp(10px, 2.8vw, 14px) !important;
    font-size: clamp(14px, 3.6vw, 16px) !important;
    line-height: 1.48 !important;
  }

  /* Khung câu hỏi: co giãn đúng nội dung để thanh điều hướng luôn gắn sát đáy */
  html body main > section {
    flex: 0 0 auto !important;
    display: flex !important;
    flex-direction: column !important;
    overflow: hidden !important;
  }
  html body main > section > div:nth-child(2) {
    padding: clamp(8px, 1.4dvh, 12px) clamp(10px, 2.6vw, 14px) !important;
    gap: clamp(6px, 1.1dvh, 10px) !important;
    flex: 0 0 auto !important;
  }
  html body #probTag,
  html body #probPoints,
  html body #probTopic,
  html body #levelBadge {
    font-size: clamp(11px, 2.9vw, 12.5px) !important;
    padding: 3px clamp(7px, 2vw, 10px) !important;
  }
  html body #probStem {
    font-size: clamp(15.5px, 4.1vw, 18.5px) !important;
    line-height: 1.45 !important;
    padding: clamp(9px, 1.5dvh, 14px) clamp(10px, 2.8vw, 16px) !important;
    border-radius: 14px !important;
  }
  html body #probStem .math,
  html body #notebookBody .math,
  html body .mcq-opt-btn .math {
    font-size: 1.08em !important;
  }
  html body main section #probDiagramWrap {
    width: 100% !important;
    max-width: min(100%, 420px) !important;
    padding: 8px !important;
    margin: 0 auto !important;
    box-sizing: border-box !important;
  }
  html body main section #probDiagramWrap svg {
    display: block !important;
    width: 100% !important;
    height: auto !important;
    max-height: clamp(140px, 26dvh, 230px) !important;
    margin: 0 auto !important;
  }

  /* Khu vực đáp án / tự luận điền khuyết */
  html body #interactivePanel {
    flex: 0 0 auto !important;
    display: flex !important;
    flex-direction: column !important;
    justify-content: flex-start !important;
    gap: clamp(8px, 1.3dvh, 12px) !important;
    padding: clamp(9px, 1.5dvh, 14px) clamp(10px, 2.6vw, 14px) !important;
  }
  html body #interactivePanel > .grid {
    gap: clamp(7px, 1.2dvh, 10px) !important;
  }
  html body #interactivePanel .mcq-opt-btn {
    min-height: clamp(46px, 6.8dvh, 60px) !important;
    padding: clamp(8px, 1.2dvh, 12px) clamp(9px, 2.4vw, 14px) !important;
    border-radius: 14px !important;
    gap: clamp(8px, 2vw, 12px) !important;
  }
  html body #interactivePanel .mcq-opt-btn > span:first-child {
    width: clamp(30px, 7.6vw, 36px) !important;
    height: clamp(30px, 7.6vw, 36px) !important;
    border-radius: 10px !important;
    font-size: clamp(13.5px, 3.5vw, 16px) !important;
    flex-shrink: 0 !important;
  }
  html body #interactivePanel .mcq-opt-btn > span:last-child {
    font-size: clamp(14.5px, 3.9vw, 17px) !important;
    line-height: 1.35 !important;
    font-weight: 600 !important;
  }
  html body #interactivePanel > div:last-child {
    padding-top: clamp(6px, 1.1dvh, 10px) !important;
    gap: 8px !important;
    font-size: clamp(12.5px, 3.1vw, 14px) !important;
  }
  html body #interactivePanel > div:last-child > span {
    font-size: clamp(12.5px, 3.1vw, 14px) !important;
  }
  html body #btnMcqNextInline,
  html body #btnSwitchToEssay,
  html body #btnEssayNextAfterFill,
  html body #btnSubmitMcqExam,
  html body #btnRetryMcqExam,
  html body #btnCheckFill,
  html body #btnFillHint,
  html body #btnFillReveal {
    min-height: clamp(36px, 5.2dvh, 42px) !important;
    padding: 7px clamp(12px, 3.2vw, 16px) !important;
    font-size: clamp(13px, 3.4vw, 14.5px) !important;
    border-radius: 11px !important;
  }
  html body .blank-input {
    min-height: clamp(34px, 5dvh, 40px) !important;
    min-width: clamp(58px, 16vw, 80px) !important;
    width: clamp(84px, 24vw, 114px) !important;
    font-size: clamp(14.5px, 3.8vw, 17px) !important;
    padding: 4px 8px !important;
  }

  /* Thanh điều hướng gắn sát đáy khung câu hỏi (chạy theo chiều cao câu hỏi) */
  html body footer {
    position: static !important;
    width: 100% !important;
    max-width: 100% !important;
    overflow-x: hidden !important;
    padding-bottom: 0 !important;
    border-top: 2px solid #c7d2fe !important;
    border-image: none !important;
    box-shadow: none !important;
  }
  html body footer > div:first-child > div {
    padding: 6px 8px !important;
    gap: 5px !important;
  }
  html body #btnPrevProb {
    min-width: clamp(34px, 8.8vw, 40px) !important;
    min-height: clamp(34px, 4.8dvh, 38px) !important;
    font-size: clamp(14px, 3.8vw, 16px) !important;
    border-radius: 9px !important;
  }
  html body #problemNav {
    gap: 5px !important;
  }
  html body #problemNav button {
    min-height: clamp(34px, 4.8dvh, 38px) !important;
    min-width: clamp(38px, 9.8vw, 44px) !important;
    padding: 5px 8px !important;
    font-size: clamp(12px, 3.1vw, 13.5px) !important;
    border-radius: 9px !important;
  }
  html body #btnNextProb {
    min-height: clamp(34px, 4.8dvh, 38px) !important;
    padding: 5px clamp(10px, 2.8vw, 14px) !important;
    font-size: clamp(12.5px, 3.2vw, 14px) !important;
    border-radius: 9px !important;
  }
  html body footer > div:last-child {
    padding: 7px 8px 8px !important;
    gap: 5px !important;
    flex-wrap: nowrap !important;
    box-sizing: border-box !important;
    width: 100% !important;
    max-width: 100% !important;
  }
  html body #btnPartMcq,
  html body #btnPartEssay {
    min-height: clamp(35px, 5dvh, 40px) !important;
    padding: 5px clamp(6px, 2vw, 10px) !important;
    font-size: clamp(11.5px, 3vw, 13px) !important;
    border-radius: 9px !important;
    gap: 4px !important;
  }
  html body #mcqProgressBadge,
  html body #essayProgressBadge {
    font-size: clamp(10px, 2.6vw, 11.5px) !important;
    padding: 1px 5px !important;
  }
  html body #streakBadge,
  html body footer .bg-amber-50 {
    min-height: clamp(35px, 5dvh, 40px) !important;
    padding: 4px 8px !important;
    font-size: 12.5px !important;
    border-radius: 9px !important;
    display: inline-flex !important;
    align-items: center !important;
  }
  html body #btnChooseMethod,
  html body #btnReport {
    min-height: clamp(35px, 5dvh, 40px) !important;
    padding: 5px clamp(8px, 2.4vw, 12px) !important;
    font-size: clamp(11.5px, 3vw, 13px) !important;
    border-radius: 9px !important;
    gap: 3px !important;
    white-space: nowrap !important;
  }
  html body #btnSound,
  html body #btnResetAll {
    width: clamp(34px, 8.8vw, 40px) !important;
    height: clamp(34px, 8.8vw, 40px) !important;
    min-width: clamp(34px, 8.8vw, 40px) !important;
    font-size: clamp(15px, 4vw, 17px) !important;
    border-radius: 9px !important;
  }
  html body #btnMethodA,
  html body #btnMethodB {
    min-height: 32px !important;
    padding: 4px 10px !important;
    font-size: 12.5px !important;
  }
  html body #toast {
    bottom: calc(16px + env(safe-area-inset-bottom, 0px)) !important;
    font-size: clamp(13px, 3.3vw, 14.5px) !important;
    padding: 10px 16px !important;
  }

  /* Điện thoại dọc (<= 640px): bảng chấm tràn full mép trên, khung đề lề mảnh 8px */
  @media (max-width: 640px) {
    html body main {
      padding: 0 0 calc(14px + env(safe-area-inset-bottom, 0px)) !important;
    }
    html body #notebookPanel {
      width: 100% !important;
      margin: 0 !important;
      border-radius: 0 0 18px 18px !important;
      border-top: 0 !important;
      border-left: 0 !important;
      border-right: 0 !important;
    }
    html body #notebookPanel > div:first-child {
      padding: calc(env(safe-area-inset-top, 0px) + 8px) 12px 8px !important;
      border-radius: 0 !important;
    }
    html body main > section {
      margin: 0 8px !important;
      width: auto !important;
      border-radius: 18px !important;
    }
  }

  /* Máy tính bảng & PC (>= 641px): thoáng đẹp, căn giữa vừa mắt */
  @media (min-width: 641px) {
    html body main {
      padding: 12px 16px 20px !important;
    }
    html body #notebookPanel {
      border-radius: 20px !important;
    }
    html body #notebookBody {
      height: clamp(145px, 24dvh, 240px) !important;
    }
    html body main > section {
      border-radius: 22px !important;
    }
  }

  /* Điện thoại hẹp (<= 460px): ẩn badge chuỗi đúng để hàng nút dưới cùng vừa khít 1 hàng */
  @media (max-width: 460px) {
    html body #streakBadge,
    html body footer .bg-amber-50 { display: none !important; }
    html body footer > div:last-child { padding: 7px 6px 8px !important; gap: 4px !important; }
  }

  /* Điện thoại rất nhỏ (<= 390px): nén nhẹ khoảng cách ngang, không tràn màn */
  @media (max-width: 390px) {
    html body footer > div:last-child { padding: 6px 5px 7px !important; gap: 3px !important; }
    html body #mcqProgressBadge,
    html body #essayProgressBadge { padding: 1px 4px !important; }
  }

  /* Màn hình thấp / điện thoại xoay ngang (<= 580px chiều cao) */
  @media (max-height: 580px) {
    html body #notebookBody {
      height: clamp(88px, 19dvh, 130px) !important;
      padding: 6px 10px !important;
    }
    html body main > section > div:nth-child(2) {
      padding: 6px 10px !important;
      gap: 6px !important;
    }
    html body main section #probDiagramWrap svg {
      max-height: 120px !important;
    }
    html body #interactivePanel {
      padding: 8px 10px !important;
      gap: 6px !important;
    }
    html body #interactivePanel .mcq-opt-btn {
      min-height: 40px !important;
      padding: 6px 10px !important;
    }
  }
</style>`;

function enhanceWorksheetHtml(rawHtml) {
  const html = String(rawHtml || '');
  if (!html) return html;
  // Chỉ áp dụng theme nổi bật cho các file đề có cấu trúc tương tác quen thuộc
  const isInteractiveSheet = /id=["'](notebookPanel|probStem|interactivePanel)["']|mcq-opt-btn/.test(html);
  if (!isInteractiveSheet || html.includes('id="agy-vibrant-ws"')) return html;
  if (/<\/body>/i.test(html)) {
    return html.replace(/<\/body>/i, () => WORKSHEET_VIBRANT_CSS + '\n</body>');
  }
  return html + WORKSHEET_VIBRANT_CSS;
}

let _wsPushedHistory = false;
window.addEventListener('popstate', () => {
  if (WorksheetState.activeId) {
    _wsPushedHistory = false;
    closeWorksheet();
  }
});

function closeWorksheet(message) {
  if (WorksheetState.unsubscribeActive) {
    WorksheetState.unsubscribeActive();
    WorksheetState.unsubscribeActive = null;
  }
  WorksheetState.activeId = null;
  WorksheetState.activeMeta = null;

  const viewer = document.getElementById('worksheetViewer');
  const frame = document.getElementById('worksheetFrame');
  if (frame) frame.srcdoc = '';
  if (viewer) {
    viewer.classList.remove('active');
    viewer.setAttribute('aria-hidden', 'true');
  }
  document.body.classList.remove('ws-viewer-open');
  if (_wsPushedHistory) {
    _wsPushedHistory = false;
    try { history.back(); } catch (_) {}
  }
  if (message) showToast(message, 'warning', 4500);
}

// ====================================================
// THƯ VIỆN TÀI LIỆU ÔN TẬP
// ====================================================
async function loadDocLibrary() {
  const el = document.getElementById('docLibrary');
  if (!el) return;

  // Luon doc tu localStorage vi file base64 khong duoc luu len Firestore
  let docs = [];
  try {
    docs = JSON.parse(localStorage.getItem('study_docs') || '[]');
  } catch(e) { docs = []; }

  if (docs.length === 0) {
    el.innerHTML = `
      <div class="doc-empty">
        <div style="font-size:2.5rem;margin-bottom:8px;">📂</div>
        <p>Thầy chưa upload tài liệu nào. Hãy học bài và chờ tài liệu mới nhé! 😊</p>
      </div>`;
    return;
  }

  const topicLabel = { 'dai-so': '🔢 Đại số', 'hinh-hoc': '📐 Hình học', 'tong-hop': '📚 Tổng hợp' };
  el.innerHTML = `
    <div class="doc-grid">
      ${docs.map(doc => `
        <div class="doc-card">
          <div class="doc-card-icon">${doc.type === 'pdf' ? '📄' : doc.type === 'image' ? '🖼️' : '📝'}</div>
          <div class="doc-card-body">
            <div class="doc-card-title">${doc.title}</div>
            <div class="doc-card-meta">
              <span class="doc-tag">${topicLabel[doc.topic] || '📚 Tổng hợp'}</span>
              ${doc.hasFormula ? '<span class="doc-tag doc-tag-math">∑ Công thức</span>' : ''}
              ${doc.hasImage ? '<span class="doc-tag doc-tag-img">🖼️ Hình ảnh</span>' : ''}
            </div>
            ${doc.description ? `<div class="doc-card-desc">${doc.description}</div>` : ''}
          </div>
          <a href="${doc.fileUrl}" download="${doc.title}" class="btn btn-primary btn-sm doc-dl-btn" target="_blank">
            ⬇️ Tải về
          </a>
        </div>
      `).join('')}
    </div>
  `;
}

// Màu theo chủ đề
const TOPIC_STYLES = {
  'dai-so':   { grad: 'linear-gradient(135deg,#3b82f6,#6366f1)', shadow: 'rgba(99,102,241,0.35)', glyph: '∑', icon: '🔢' },
  'hinh-hoc': { grad: 'linear-gradient(135deg,#10b981,#06b6d4)', shadow: 'rgba(16,185,129,0.35)', glyph: '△', icon: '📐' },
  'tong-hop': { grad: 'linear-gradient(135deg,#f59e0b,#ef4444)', shadow: 'rgba(239,68,68,0.35)',  glyph: '∞', icon: '📚' },
};
const TOPIC_NAMES = { 'dai-so': 'Đại số', 'hinh-hoc': 'Hình học', 'tong-hop': 'Tổng hợp' };

async function loadSetList() {
  const el = document.getElementById('setList');
  if (!el) return;

  let sets = [];

  try {
    if (AppState.useFirebase && AppState.db) {
      // Không dùng orderBy để tránh lỗi composite index
      const snap = await AppState.db.collection('question_sets').get();
      sets = snap.docs.map(d => {
        const data = d.data();
        const uploadedAt = data.uploadedAt?.toDate?.()?.toISOString?.() || data.uploadedAt || '';
        return { ...data, uploadedAt };
      });
      sets.sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt));
    } else {
      const stored = JSON.parse(localStorage.getItem('question_sets') || '{}');
      sets = Object.values(stored).sort((a,b) => (b.uploadedAt||'').localeCompare(a.uploadedAt||''));
    }
  } catch(e) {
    console.error('loadSetList error:', e);
    sets = [];
  }

  if (sets.length === 0) {
    // Không có bộ đề nào → hiện topic mẫu như cũ
    const topicStyles = [
      { grad: 'linear-gradient(135deg,#3b82f6,#6366f1)', shadow: 'rgba(99,102,241,0.35)', glyph: '∑' },
      { grad: 'linear-gradient(135deg,#10b981,#06b6d4)', shadow: 'rgba(16,185,129,0.35)', glyph: '△' },
      { grad: 'linear-gradient(135deg,#f59e0b,#ef4444)', shadow: 'rgba(239,68,68,0.35)',  glyph: '∞' },
    ];
    el.innerHTML = `
      <div class="home-topics">
        ${TOPICS.map((t, i) => `
          <div class="home-topic-card" onclick="selectSet(null,'${t.id}')"
               style="--tgrad:${topicStyles[i].grad};--tshadow:${topicStyles[i].shadow}">
            <div class="htc-glyph">${topicStyles[i].glyph}</div>
            <div class="htc-body">
              <div class="htc-icon">${t.icon}</div>
              <div class="htc-name">${t.name}</div>
              <div class="htc-desc">${t.desc}</div>
            </div>
            <div class="htc-footer"><span class="htc-arrow">→</span></div>
          </div>
        `).join('')}
      </div>
    `;
    return;
  }

  // Hiển thị TỪNG bộ đề riêng biệt — không gom theo topic
  const LEVEL_LABELS = { tb:'📗 TB', kha:'📘 Khá', tot:'📙 Tốt', xs:'📕 XS' };
  let html = `<div class="home-topics">`;
  sets.forEach(s => {
    const ts = TOPIC_STYLES[s.topic] || TOPIC_STYLES['tong-hop'];
    const lvLabel = LEVEL_LABELS[s.level || 'tb'] || '📗 TB';
    const uploadDate = s.uploadedAt ? new Date(s.uploadedAt).toLocaleDateString('vi-VN') : '';
    const safeSetId = encodeURIComponent(s.setId);
    html += `
      <div class="home-topic-card set-card-individual"
           data-setid="${safeSetId}"
           data-topic="${s.topic || 'tong-hop'}"
           data-level="${s.level || 'tb'}"
           style="--tgrad:${ts.grad};--tshadow:${ts.shadow};cursor:pointer;">
        <div class="htc-glyph">${ts.glyph}</div>
        <div class="htc-body">
          <div style="display:flex;align-items:center;gap:6px;margin-bottom:4px;flex-wrap:wrap;">
            <span style="font-size:0.95rem;">${ts.icon}</span>
            <span style="font-size:0.6rem;background:rgba(255,255,255,0.25);padding:1px 6px;border-radius:8px;font-weight:700;">${lvLabel}</span>
            <span style="font-size:0.6rem;background:rgba(255,255,255,0.2);padding:1px 6px;border-radius:8px;">${(TOPIC_NAMES[s.topic]||'Tổng hợp').toUpperCase()}</span>
          </div>
          <div class="htc-name" style="font-size:0.9rem;line-height:1.3;">${s.setName}</div>
          <div class="htc-desc" style="margin-top:4px;">📝 ${s.count||'?'} câu${uploadDate ? ' · 📅 '+uploadDate : ''}</div>
        </div>
        <div class="htc-footer"><span class="htc-arrow">→</span></div>
      </div>`;
  });
  html += `</div>`;
  el.innerHTML = html;

  // Gắn event listener sau khi render
  el.querySelectorAll('.set-card-individual[data-setid]').forEach(card => {
    card.addEventListener('click', () => {
      const setId = decodeURIComponent(card.dataset.setid);
      const topic = card.dataset.topic;
      const level = card.dataset.level;
      console.log('🎯 loadSetList click:', setId, topic, level);
      selectSet(setId, topic, level);
    });
  });
}

// Chọn bộ đề cụ thể
async function selectSet(setId, topicId, levelId) {
  const nameInput = document.getElementById('studentName');
  const classInput = document.getElementById('studentClass');
  const levelSelect = document.getElementById('studentLevel');

  if (!nameInput || nameInput.value.trim().length < 2) {
    showToast('Vui lòng nhập họ tên (ít nhất 2 ký tự)!', 'warning');
    nameInput && nameInput.focus();
    return;
  }

  const lvId = levelId || AppState.selectedLevel || (levelSelect && levelSelect.value) || 'tb';
  if (!lvId) {
    showToast('Vui lòng chọn trình độ của em!', 'warning');
    return;
  }

  const classVal = (classInput ? classInput.value.trim() : '') || '9?';
  AppState.student = { name: nameInput.value.trim(), class: classVal, level: lvId };
  AppState.currentTopic = TOPICS.find(t => t.id === topicId) || { id: topicId, name: TOPIC_NAMES[topicId] || topicId, icon: '📚' };
  AppState.selectedLevel = lvId;

  showWelcomeBanner(AppState.student.name);
  showToast('Đang tải câu hỏi...', 'info', 1500);

  try {
    let questions;
    if (setId) {
      // Luôn lấy đúng bộ đề theo setId — KHÔNG gom với bộ đề khác
      questions = await fetchQuestionsBySet(setId);
      if (questions.length === 0) {
        // Thử thêm 1 lần từ Firebase không dùng cache
        if (AppState.useFirebase && AppState.db) {
          try {
            const retry = await AppState.db.collection('questions')
              .where('setId','==',setId).get();
            if (!retry.empty) questions = retry.docs.map(d => ({ id: d.id, ...d.data() }));
          } catch(e) {}
        }
      }
      if (questions.length === 0) {
        showToast('❌ Bộ đề chưa có câu hỏi hoặc đang tải! Thử lại sau vài giây.', 'error', 4000);
        console.error('❌ Không tìm thấy câu nào cho setId:', setId);
        return;
      }
    } else {
      // Không có setId → dùng câu mẫu theo khu vực
      questions = await fetchQuestions(topicId, lvId);
      if (questions.length === 0) {
        showToast('Không có câu hỏi mẫu cho chủ đề này!', 'error');
        return;
      }
    }

    // Lưu thông tin bộ đề đang làm
    AppState.currentSetId = setId || null;

    questions = shuffleArray(questions);

    AppState.questions = questions;
    AppState.currentIndex = 0;
    AppState.answers = {};
    AppState.isSubmitted = false;
    AppState.totalTime = Math.max(questions.length * 120, 600);
    AppState.timeLeft = AppState.totalTime;
    AppState.startTime = Date.now();

    renderQuiz();
    startTimer();
    setTimeout(() => { if (window.MathJax && MathJax.typesetPromise) MathJax.typesetPromise(); }, 100);

  } catch (error) {
    showToast('Lỗi tải câu hỏi: ' + error.message, 'error');
  }
}

// Đọc câu hỏi theo setId cụ thể
async function fetchQuestionsBySet(setId) {
  if (!setId) {
    console.warn('⚠️ fetchQuestionsBySet: setId rỗng!');
    return [];
  }
  console.log('🔍 fetchQuestionsBySet:', setId);

  if (AppState.useFirebase && AppState.db) {
    try {
      const snap = await AppState.db.collection('questions').where('setId','==',setId).get();
      console.log(`📦 Firebase questions cho set "${setId}":`, snap.size);
      if (!snap.empty) return snap.docs.map(d => ({ id: d.id, ...d.data() }));
      // Firebase trả về rỗng → thử localStorage
      console.warn('⚠️ Firebase trả về 0 câu, thử localStorage...');
    } catch(e) {
      console.error('❌ Lỗi Firebase fetchQuestionsBySet:', e.message);
    }
  }

  // localStorage fallback — key là setId
  const allQ = JSON.parse(localStorage.getItem('quiz_questions_v2') || '{}');
  const localQuestions = allQ[setId] || [];
  console.log(`📦 localStorage questions cho set "${setId}":`, localQuestions.length);

  if (localQuestions.length === 0) {
    // Debug: in ra tất cả keys đang có
    console.warn('⚠️ Không tìm thấy set. Các setId đang có:', Object.keys(allQ));
  }

  return localQuestions;
}

// Chọn chủ đề (giữ lại để tương thích)
async function selectTopic(topicId) {
  return selectSet(null, topicId);
}

// ====================================================
// GIAO DIỆN LÀM BÀI
// ====================================================
function renderQuiz() {
  const app = document.getElementById('app');
  if (!app) return;

  const topic = AppState.currentTopic;
  const total = AppState.questions.length;
  const answered = Object.keys(AppState.answers).length;
  const pct = total > 0 ? Math.round((AppState.currentIndex + 1) / total * 100) : 0;

  app.innerHTML = `
    <!-- Thanh tiến trình ôn tập -->
    ${renderStudyProgress(answered, total)}

    <!-- Quiz header -->
    <div class="quiz-header card mb-3">
      <div class="quiz-meta">
        <span>📚 ${topic.name}</span>
        <span>👤 ${AppState.student.name} - ${AppState.student.class}</span>
        <span class="timer" id="timerDisplay">⏱️ ${formatTime(AppState.timeLeft)}</span>
      </div>
      <div class="progress-bar-wrap">
        <div class="progress-bar" id="progressBar" style="width:${pct}%"></div>
      </div>
      <div style="display:flex;justify-content:space-between;font-size:0.82rem;color:var(--text-muted);margin-top:4px;">
        <span>Câu ${AppState.currentIndex + 1} / ${total}</span>
        <span>Đã trả lời: ${answered} / ${total}</span>
      </div>
    </div>

    <!-- Câu hỏi -->
    <div class="card mb-3" id="questionCard">
      ${renderQuestion()}
    </div>

    <!-- Điều hướng -->
    <div class="quiz-nav card mb-3">
      <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;">
        <button class="btn btn-outline" onclick="prevQuestion()" ${AppState.currentIndex === 0 ? 'disabled' : ''}>
          ← Câu trước
        </button>
        <div class="question-dots" id="questionDots">
          ${AppState.questions.map((_, i) => `
            <button class="dot ${i === AppState.currentIndex ? 'active' : ''} ${AppState.answers[i] !== undefined ? 'answered' : ''}"
                    onclick="goToQuestion(${i})">${i + 1}</button>
          `).join('')}
        </div>
        ${AppState.currentIndex < total - 1
          ? `<button class="btn btn-primary" onclick="nextQuestion()">Câu tiếp →</button>`
          : `<button class="btn btn-success" onclick="confirmSubmit()">✅ Nộp bài</button>`
        }
      </div>
    </div>

    <!-- Nút nộp bài -->
    <div style="text-align:center;">
      <button class="btn btn-outline btn-sm" onclick="confirmSubmit()">🏁 Nộp bài sớm</button>
    </div>
  `;
}

function renderQuestion() {
  const q = AppState.questions[AppState.currentIndex];
  const selected = AppState.answers[AppState.currentIndex];
  const alreadyAnswered = selected !== undefined;
  const opts = ['A', 'B', 'C', 'D'];

  // Hình ảnh minh họa (nếu có)
  const imgHtml = q.imageUrl ? `
    <div style="text-align:center;margin:12px 0;">
      <img src="${q.imageUrl}" alt="Hình minh họa câu ${AppState.currentIndex+1}"
           style="max-width:100%;max-height:320px;border-radius:10px;border:1px solid var(--border);box-shadow:0 2px 8px rgba(0,0,0,.1);">
    </div>` : '';

  // Khi đã chọn: highlight đáp án đúng/sai, vô hiệu hóa tất cả nút
  const getOptClass = (i) => {
    if (!alreadyAnswered) return selected === i ? 'selected' : '';
    if (i === q.correct) return 'reveal-correct';
    if (i === selected) return selected === q.correct ? 'correct-flash' : 'wrong-flash';
    return 'disabled-opt';
  };

  // Giải thích khi sai
  const explainHtml = (alreadyAnswered && selected !== q.correct) ? `
    <div class="explain-box" id="explainBox">
      ❌ Sai rồi! Đáp án đúng là <strong>${opts[q.correct]}.</strong> <span class="explain-math">${q.options[q.correct]}</span>
      — xem lại để rút kinh nghiệm nhé! 📖
    </div>` : '';

  const html = `
    <div class="card-header">
      <h3 style="font-size:1rem;font-weight:600;line-height:1.6;">
        Câu ${AppState.currentIndex + 1}: ${q.text}
      </h3>
    </div>
    <div class="card-body">
      ${imgHtml}
      <div class="options-list">
        ${q.options.map((opt, i) => `
          <button class="option-btn ${getOptClass(i)}"
                  ${alreadyAnswered ? 'disabled' : `onclick="selectAnswer(${i})"`}
                  style="${alreadyAnswered ? 'cursor:default;' : ''}">
            <span class="option-label">${opts[i]}</span>
            <span class="option-text">${opt}</span>
          </button>
        `).join('')}
      </div>
      ${explainHtml}
    </div>
  `;

  // Re-render MathJax sau khi nội dung được chèn vào DOM
  setTimeout(() => {
    if (window.MathJax && MathJax.typesetPromise) {
      const card = document.getElementById('questionCard');
      if (card) MathJax.typesetPromise([card]);
    }
  }, 80);

  return html;
}

function selectAnswer(optionIndex) {
  if (AppState.isSubmitted) return;
  // Không cho chọn lại nếu câu này đã có đáp án
  if (AppState.answers[AppState.currentIndex] !== undefined) return;

  const q = AppState.questions[AppState.currentIndex];
  const isCorrect = optionIndex === q.correct;

  AppState.answers[AppState.currentIndex] = optionIndex;

  if (isCorrect) {
    // ✅ ĐÚNG: pháo hoa toàn màn hình + vỗ tay + re-render câu với trạng thái khoá
    playCorrectSound();
    launchFullscreenFireworks();
    showToast('🎉 Chính xác! Rất tốt!', 'success', 1500);

    // Re-render để lock nút và highlight đúng
    const card = document.getElementById('questionCard');
    if (card) {
      card.innerHTML = renderQuestionLocked(q, optionIndex, true);
      if (window.MathJax && MathJax.typesetPromise) MathJax.typesetPromise([card]);
    }
    updateDots();

  } else {
    // ❌ SAI: âm tuột + rung + hiện đáp án + giải thích
    playWrongSound();
    showToast('💪 Chưa đúng — xem đáp án và cố lên!', 'warning', 2000);

    // Re-render để lock nút, highlight sai/đúng, hiện explain
    const card = document.getElementById('questionCard');
    if (card) {
      card.innerHTML = renderQuestionLocked(q, optionIndex, false);
      if (window.MathJax && MathJax.typesetPromise) MathJax.typesetPromise([card]);
      // Rung thẻ câu hỏi
      card.style.animation = 'none';
      requestAnimationFrame(() => {
        card.style.animation = 'shake .45s ease';
        setTimeout(() => card.style.animation = '', 500);
      });
    }
    updateDots();
    // Không tự động chuyển câu khi sai — học sinh đọc giải thích rồi tự bấm tiếp
  }
}

// Render câu hỏi ở trạng thái đã khoá (sau khi chọn)
function renderQuestionLocked(q, selected, isCorrect) {
  const opts = ['A', 'B', 'C', 'D'];
  const imgHtml = q.imageUrl ? `
    <div style="text-align:center;margin:12px 0;">
      <img src="${q.imageUrl}" alt="Hình minh họa"
           style="max-width:100%;max-height:320px;border-radius:10px;border:1px solid var(--border);">
    </div>` : '';

  const explainHtml = !isCorrect ? `
    <div class="explain-box" id="explainBox">
      ❌ Sai rồi! Đáp án đúng là <strong>${opts[q.correct]}.</strong> <span class="explain-math">${q.options[q.correct]}</span>
      — xem lại để rút kinh nghiệm nhé! 📖
    </div>` : `
    <div style="margin-top:12px;padding:10px 16px;background:linear-gradient(135deg,#f0fdf4,#dcfce7);border:1.5px solid #86efac;border-radius:8px;font-size:0.88rem;color:#166534;animation:firework-pop .35s ease;">
      ✅ Chính xác! Tiếp tục phát huy nhé! 🌟
    </div>`;

  // Lời nhắn của thầy: ưu tiên hiện q.explanation (lời giải thích đáp án đúng do GV soạn),
  // nếu không có thì dùng lời nhắn tự động "lầy lội".
  // Khi đúng: bấm "Tiếp tục →" → chuyển câu. Khi sai: bấm "Đóng" → chỉ đóng.
  const msgId = 'teacherMsg_' + AppState.currentIndex;

  // Nội dung lời nhắn
  let msgContent;
  if (q.explanation) {
    msgContent = `
      <div class="tmsg-explain-body">
        <span class="teacher-avatar">👨‍🏫</span>
        <div>
          <div class="tmsg-explain-label">💡 Thầy giải thích đáp án ${isCorrect ? 'đúng' : `đúng (${['A','B','C','D'][q.correct]}. ${q.options[q.correct]})`}:</div>
          <div class="tmsg-explain-text">${q.explanation}</div>
        </div>
      </div>`;
  } else {
    const autoMsg = getTeacherMsg(isCorrect);
    msgContent = `
      <div class="tmsg-auto-body">
        <span class="teacher-avatar">👨‍🏫</span>
        <span><strong>Thầy nhắn:</strong> ${autoMsg}</span>
      </div>`;
  }

  const teacherHtml = `
    <div class="teacher-msg-box ${isCorrect ? 'correct-msg' : 'wrong-msg'}" id="${msgId}" style="position:relative;">
      <button class="tmsg-close-x" onclick="closeTeacherMsgAndAdvance('${msgId}')" title="Đóng và sang câu tiếp">✕</button>
      ${msgContent}
    </div>`;

  return `
    <div class="card-header">
      <h3 style="font-size:1rem;font-weight:600;line-height:1.6;">
        Câu ${AppState.currentIndex + 1}: ${q.text}
      </h3>
    </div>
    <div class="card-body">
      ${imgHtml}
      <div class="options-list">
        ${q.options.map((opt, i) => {
          let cls = 'disabled-opt';
          if (i === q.correct) cls = 'reveal-correct';
          else if (i === selected && !isCorrect) cls = 'wrong-flash';
          return `
            <button class="option-btn ${cls}" disabled style="cursor:default;">
              <span class="option-label">${opts[i]}</span>
              <span class="option-text">${opt}</span>
            </button>`;
        }).join('')}
      </div>
      ${explainHtml}
      ${teacherHtml}
    </div>
  `;
}



// Đóng lời nhắn đúng và chuyển câu tiếp
function closeTeacherMsgAndAdvance(msgId) {
  const el = document.getElementById(msgId);
  if (el) el.style.display = 'none';
  const idx = msgId.replace('teacherMsg_', '');
  if (window._teacherMsgTimers && window._teacherMsgTimers[idx]) {
    clearInterval(window._teacherMsgTimers[idx]);
    delete window._teacherMsgTimers[idx];
  }
  if (AppState.currentIndex < AppState.questions.length - 1) nextQuestion();
}

function updateDots() {
  const dots = document.getElementById('questionDots');
  if (!dots) return;
  dots.innerHTML = AppState.questions.map((_, i) => `
    <button class="dot ${i === AppState.currentIndex ? 'active' : ''} ${AppState.answers[i] !== undefined ? 'answered' : ''}"
            onclick="goToQuestion(${i})">${i + 1}</button>
  `).join('');
}

function nextQuestion() {
  if (AppState.currentIndex < AppState.questions.length - 1) {
    AppState.currentIndex++;
    renderQuiz();
  }
}

function prevQuestion() {
  if (AppState.currentIndex > 0) {
    AppState.currentIndex--;
    renderQuiz();
  }
}

function goToQuestion(index) {
  AppState.currentIndex = index;
  renderQuiz();
}

function confirmSubmit() {
  const answered = Object.keys(AppState.answers).length;
  const total = AppState.questions.length;
  const unanswered = total - answered;

  if (unanswered > 0) {
    if (!confirm(`Bạn còn ${unanswered} câu chưa trả lời. Vẫn muốn nộp bài?`)) return;
  }
  submitQuiz();
}

// ====================================================
// NỘP BÀI VÀ KẾT QUẢ
// ====================================================
async function submitQuiz() {
  if (AppState.isSubmitted) return;
  AppState.isSubmitted = true;

  stopTimer();

  const questions = AppState.questions;
  const answers = AppState.answers;
  const timeTaken = Math.round((Date.now() - AppState.startTime) / 1000);

  let correct = 0;
  questions.forEach((q, i) => {
    if (answers[i] === q.correct) correct++;
  });

  const total = questions.length;
  const score = parseFloat((correct / total * 10).toFixed(1));

  const resultData = {
    studentName: AppState.student.name,
    studentClass: AppState.student.class,
    level: AppState.selectedLevel || 'tb',
    topic: AppState.currentTopic.id,
    topicName: AppState.currentTopic.name,
    score,
    correct,
    total,
    timeTaken,
    answers: Object.fromEntries(Object.entries(answers).map(([k, v]) => [k, v])),
  };

  // Lưu kết quả
  try {
    await saveResult(resultData);
  } catch (e) {
    console.error('Lỗi lưu kết quả:', e);
  }

  // Lưu snapshot câu hỏi vào localStorage VÀ Firebase để xem lại từ bất kỳ thiết bị
  try {
    const reviewKey = 'review_' + AppState.student.name + '_' + AppState.student.class;
    const reviewData = {
      studentName: AppState.student.name,
      studentClass: AppState.student.class,
      level: AppState.selectedLevel || 'tb',
      score, correct, total, timeTaken,
      topicName: AppState.currentTopic.name,
      savedAt: new Date().toISOString(),
      questions: questions.map(q => ({
        text: q.text,
        options: q.options,
        correct: q.correct,
        explanation: q.explanation || '',
        imageUrl: q.imageUrl || '',
      })),
      answers: Object.fromEntries(Object.entries(answers).map(([k, v]) => [k, v])),
    };
    await saveReview(reviewKey, reviewData);
  } catch(e) { console.warn('Lỗi lưu review:', e); }

  renderResult(resultData, questions, answers);
  setTimeout(() => { if (window.MathJax && MathJax.typesetPromise) MathJax.typesetPromise(); }, 150);
}

// ====================================================
// LỜI KHUYÊN THEO KHU VỰC ĐIỂM
// ====================================================
function renderLevelAdvice(score) {
  let cfg;
  if (score < 5) {
    cfg = {
      cls: 'advice-tb',
      icon: '📗',
      title: 'Khu vực Trung Bình — Em đang xây nền tảng!',
      color: '#4b5563',
      bg: 'linear-gradient(135deg,#f9fafb,#f3f4f6)',
      border: '#9ca3af',
      tips: [
        '📌 Ôn lại công thức cơ bản trước khi làm bài tiếp theo.',
        '🔁 Làm lại những câu sai để hiểu rõ lỗi sai của mình.',
        '⏰ Dành ít nhất 20 phút/ngày để luyện tập đều đặn.',
        '💬 Hỏi thầy ngay khi có câu nào không hiểu — đừng bỏ qua!',
      ],
      next: '🎯 Mục tiêu: Đạt 5.0+ để lên Khu vực Khá!',
    };
  } else if (score < 6.5) {
    cfg = {
      cls: 'advice-kha',
      icon: '📘',
      title: 'Khu vực Khá — Em đang tiến bộ rõ rệt!',
      color: '#1d4ed8',
      bg: 'linear-gradient(135deg,#eff6ff,#dbeafe)',
      border: '#3b82f6',
      tips: [
        '🧩 Luyện thêm các dạng bài trung cấp: phương trình bậc 2, tam giác đồng dạng.',
        '⏱️ Tập làm bài nhanh hơn — thi thật không có nhiều thời gian đâu nhé!',
        '📐 Vẽ hình cẩn thận khi làm bài hình học, tránh nhầm dữ kiện.',
        '🔍 Kiểm tra lại bài sau khi làm — tránh sai do bất cẩn.',
      ],
      next: '🎯 Mục tiêu: Đạt 6.5+ để lên Khu vực Tốt!',
    };
  } else if (score < 8) {
    cfg = {
      cls: 'advice-tot',
      icon: '📙',
      title: 'Khu vực Tốt — Em đang chinh phục bài khó!',
      color: '#065f46',
      bg: 'linear-gradient(135deg,#f0fdf4,#dcfce7)',
      border: '#10b981',
      tips: [
        '🏆 Thử thách bản thân với các bài toán có lời văn phức tạp.',
        '🎯 Rèn kỹ năng phân tích đề — đọc kỹ trước khi chọn đáp án.',
        '📊 Luyện các dạng bài tổng hợp kết hợp đại số và hình học.',
        '⚡ Tăng tốc độ làm bài — mục tiêu hoàn thành trong 3/4 thời gian.',
      ],
      next: '🎯 Mục tiêu: Đạt 8.0+ để lên Khu vực Xuất Sắc!',
    };
  } else {
    cfg = {
      cls: 'advice-xs',
      icon: '📕',
      title: 'Khu vực Xuất Sắc — Em là chiến binh đỉnh cao!',
      color: '#92400e',
      bg: 'linear-gradient(135deg,#fffbeb,#fef3c7)',
      border: '#f59e0b',
      tips: [
        '👑 Ôn tập các dạng bài "bẫy" — đề thi lớp 10 thường có 1-2 câu cực khó.',
        '🧠 Luyện tư duy phản biện: tại sao đáp án sai lại sai?',
        '🎓 Hỗ trợ bạn bè cùng lớp — dạy người khác là cách học tốt nhất!',
        '🔥 Giữ vững phong độ, đừng chủ quan — ôn đều đặn mỗi ngày!',
      ],
      next: score >= 10 ? '🏆 Em đã đạt đỉnh cao tuyệt đối — Thầy cực kỳ tự hào!' : '🎯 Mục tiêu: Giữ vững và chinh phục điểm 10 tuyệt đối!',
    };
  }

  return `
    <div class="level-advice-box" style="background:${cfg.bg};border:2px solid ${cfg.border};color:${cfg.color};">
      <div class="level-advice-title">${cfg.icon} ${cfg.title}</div>
      <ul class="level-advice-tips">
        ${cfg.tips.map(t => `<li>${t}</li>`).join('')}
      </ul>
      <div class="level-advice-next">${cfg.next}</div>
    </div>
  `;
}

// Toggle xem lại bài làm
function toggleReview() {
  const section = document.getElementById('reviewSection');
  if (!section) return;
  const isHidden = section.style.display === 'none';
  section.style.display = isHidden ? '' : 'none';
  if (isHidden) {
    section.scrollIntoView({ behavior: 'smooth', block: 'start' });
    setTimeout(() => { if (window.MathJax && MathJax.typesetPromise) MathJax.typesetPromise([section]); }, 150);
  }
}

// Lọc câu đúng/sai trong phần xem lại
function filterReview(type) {
  const items = document.querySelectorAll('.review-item');
  items.forEach(item => {
    const isCorrect = item.dataset.correct === 'true';
    if (type === 'all') item.style.display = '';
    else if (type === 'wrong') item.style.display = isCorrect ? 'none' : '';
    else if (type === 'correct') item.style.display = isCorrect ? '' : 'none';
  });
  // Highlight active filter btn
  ['filterAll','filterWrong','filterCorrect'].forEach(id => {
    const btn = document.getElementById(id);
    if (btn) btn.style.fontWeight = (id === 'filter' + type.charAt(0).toUpperCase() + type.slice(1)) ? '800' : '';
  });
}

function renderResult(result, questions, answers) {
  const app = document.getElementById('app');
  if (!app) return;

  const rank = getRank(result.score);
  const grade = result.score >= 9 ? '👑 Đại Cao Thủ' : result.score >= 8 ? '🔮 Huyền Thoại' : result.score >= 6.5 ? '💎 Chiến Binh' : result.score >= 5 ? '🏅 Bạch Kim' : '🥈 Tân Binh';
  const scoreClass = result.score >= 8 ? 'high' : result.score >= 5 ? 'mid' : 'low';
  const time = `${Math.floor(result.timeTaken/60)} phút ${result.timeTaken % 60} giây`;

  // Kiểm tra giải nỗ lực
  const effortAwards = checkEffortAwards(result.studentName, result.score);
  const effortHtml = effortAwards.length > 0 ? `
    <div class="effort-awards">
      ${effortAwards.map(a => `
        <div class="effort-award-card ${a.type}">
          <div class="effort-award-icon">${a.icon}</div>
          <div class="effort-award-body">
            <div class="effort-award-title">🏅 ${a.title}</div>
            <div class="effort-award-desc">${a.desc}</div>
          </div>
        </div>
      `).join('')}
    </div>` : '';

  const lv = LEVELS[result.level || 'tb'] || LEVELS.tb;

  app.innerHTML = `
    <div class="card mb-4">
      <div class="card-header">
        <h2>📊 Kết quả bài thi</h2>
      </div>
      <div class="card-body" style="text-align:center;">
        <div class="score-big score-${scoreClass}">${result.score}<span style="font-size:1.2rem;">/10</span></div>
        <div style="font-size:1.5rem;margin:8px 0;">${grade}</div>

        <!-- Danh hiệu + trình độ -->
        <div style="margin:12px 0 6px;display:flex;align-items:center;justify-content:center;gap:10px;flex-wrap:wrap;">
          ${renderRankBadge(result.score)}
          <span class="set-level-badge ${lv.badge}">${lv.icon} Khu vực ${lv.name}</span>
        </div>
        <div style="font-size:0.85rem;color:var(--text-muted);margin-bottom:10px;">
          ${rank.emoji} Danh hiệu: <strong>${rank.title}</strong> — <em>${rank.tierLabel}</em>
        </div>

        <!-- Hình ảnh kích thích động lực -->
        ${renderMotivationImage(result.score)}

        <div style="color:var(--text-muted);margin-bottom:16px;font-size:0.88rem;">
          ${result.studentName} - ${result.studentClass} | ${result.topicName} | ⏱️ ${time}
        </div>

        ${effortHtml}

        <div class="stats-grid mb-4" style="max-width:500px;margin:16px auto 0;">
          <div class="stats-card"><span class="icon">✅</span><div class="info"><div class="num">${result.correct}</div><div class="lbl">Câu đúng</div></div></div>
          <div class="stats-card"><span class="icon">❌</span><div class="info"><div class="num">${result.total - result.correct}</div><div class="lbl">Câu sai</div></div></div>
          <div class="stats-card"><span class="icon">📊</span><div class="info"><div class="num">${Math.round(result.correct/result.total*100)}%</div><div class="lbl">Tỉ lệ đúng</div></div></div>
        </div>
        <!-- Lời khuyên theo khu vực -->
        ${renderLevelAdvice(result.score)}

        <div style="display:flex;gap:12px;justify-content:center;flex-wrap:wrap;margin-top:16px;">
          <button class="btn btn-primary" onclick="location.reload()">🔄 Làm bài lại</button>
          <button class="btn btn-review" onclick="toggleReview()">📋 Xem lại bài làm</button>
          <a href="rank.html" class="btn btn-outline">🏆 Xem bảng xếp hạng</a>
        </div>
      </div>
    </div>

    <!-- Chi tiết từng câu - ẩn mặc định, bấm nút mới mở -->
    <div class="card" id="reviewSection" style="display:none;">
      <div class="card-header" style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;">
        <h2>📝 Xem lại bài làm</h2>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button class="btn btn-sm btn-outline" onclick="filterReview('all')" id="filterAll">📋 Tất cả (${questions.length})</button>
          <button class="btn btn-sm" style="background:#fee2e2;color:#991b1b;border:1.5px solid #f87171;" onclick="filterReview('wrong')" id="filterWrong">❌ Câu sai (${questions.filter((q,i)=>answers[i]!==q.correct).length})</button>
          <button class="btn btn-sm" style="background:#dcfce7;color:#14532d;border:1.5px solid #4ade80;" onclick="filterReview('correct')" id="filterCorrect">✅ Câu đúng (${questions.filter((q,i)=>answers[i]===q.correct).length})</button>
        </div>
      </div>
      <div class="card-body" id="reviewBody">
        ${questions.map((q, i) => {
          const userAns = answers[i];
          const isCorrect = userAns === q.correct;
          const opts = ['A', 'B', 'C', 'D'];
          return `
            <div class="review-item ${isCorrect ? 'correct' : 'wrong'}" data-correct="${isCorrect}">
              <div class="review-header">
                <span class="review-num">${i + 1}</span>
                <span class="review-result">${isCorrect ? '✅ Đúng' : '❌ Sai — cần ôn lại!'}</span>
              </div>
              <div class="review-question">${q.text}</div>
              ${q.imageUrl ? `<div style="margin:8px 0;"><img src="${q.imageUrl}" style="max-width:100%;max-height:220px;border-radius:8px;border:1px solid var(--border);"></div>` : ''}
              <div class="review-options">
                ${q.options.map((opt, j) => `
                  <div class="review-option ${j === q.correct ? 'correct-opt' : ''} ${j === userAns && !isCorrect ? 'wrong-opt' : ''}">
                    <strong>${opts[j]}.</strong> ${opt}
                    ${j === q.correct ? ' <span style="color:#059669;font-weight:700;">← Đáp án đúng</span>' : ''}
                    ${j === userAns && !isCorrect ? ' <span style="color:#dc2626;font-weight:700;">← Em đã chọn</span>' : ''}
                  </div>
                `).join('')}
              </div>
              ${!isCorrect && q.explanation ? `
                <div class="review-explanation">
                  <span class="review-explain-icon">💡</span>
                  <div><strong>Thầy giải thích:</strong> ${q.explanation}</div>
                </div>` : ''}
              ${!isCorrect ? `<div class="review-wrong-tip">📌 Hãy ôn lại dạng bài này để không bị sai lần sau!</div>` : ''}
            </div>
          `;
        }).join('')}
      </div>
    </div>
  `;
}

// ====================================================
// TIMER
// ====================================================
function startTimer() {
  stopTimer();
  AppState.timer = setInterval(() => {
    AppState.timeLeft--;
    updateTimerDisplay();
    if (AppState.timeLeft <= 0) {
      stopTimer();
      showToast('⏰ Hết giờ! Tự động nộp bài.', 'warning', 3000);
      setTimeout(submitQuiz, 1000);
    }
  }, 1000);
}

function stopTimer() {
  if (AppState.timer) {
    clearInterval(AppState.timer);
    AppState.timer = null;
  }
}

function updateTimerDisplay() {
  const el = document.getElementById('timerDisplay');
  if (!el) return;
  el.textContent = `⏱️ ${formatTime(AppState.timeLeft)}`;
  el.style.color = AppState.timeLeft < 60 ? 'var(--danger)' : '';
}

function formatTime(seconds) {
  const m = Math.floor(seconds / 60).toString().padStart(2, '0');
  const s = (seconds % 60).toString().padStart(2, '0');
  return `${m}:${s}`;
}

// ====================================================
// TIỆN ÍCH
// ====================================================
function shuffleArray(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ====================================================
// MODAL XEM LẠI BÀI LÀM (cho bảng xếp hạng)
// ====================================================
async function showStudentReviewModal(studentName, studentClass) {
  // Xoá modal cũ nếu có
  const oldModal = document.getElementById('reviewModal');
  if (oldModal) oldModal.remove();

  // Hiện modal loading trước
  const modal = document.createElement('div');
  modal.id = 'reviewModal';
  modal.className = 'review-modal-overlay';
  modal.onclick = (e) => { if (e.target === modal) modal.remove(); };
  modal.innerHTML = `
    <div class="review-modal-box" style="min-height:200px;display:flex;align-items:center;justify-content:center;flex-direction:column;gap:16px;">
      <div class="spinner"></div>
      <p style="color:var(--text-muted);font-size:0.9rem;">Đang tải bài làm của <strong>${studentName}</strong>...</p>
    </div>`;
  document.body.appendChild(modal);

  // Lấy review data (local + Firebase fallback)
  const reviewData = await fetchReview(studentName, studentClass);

  if (!reviewData || !reviewData.questions) {
    modal.innerHTML = `
      <div class="review-modal-box">
        <div class="review-modal-header">
          <h3>📋 Xem lại bài làm — ${studentName}</h3>
          <button class="review-modal-close" onclick="document.getElementById('reviewModal').remove()">✕</button>
        </div>
        <div class="review-modal-body" style="text-align:center;padding:40px 20px;color:var(--text-muted);">
          <div style="font-size:3rem;margin-bottom:12px;">📂</div>
          <p>Chưa có dữ liệu bài làm của <strong>${studentName}</strong>.</p>
          <p style="font-size:0.85rem;color:#6b7280;">Bài làm sẽ tự động lưu sau khi học sinh nộp bài từ phiên bản này trở đi.</p>
        </div>
      </div>`;
    return;
  }

  const opts = ['A','B','C','D'];
  const wrongCount = reviewData.questions.filter((q,i) => reviewData.answers[i] !== q.correct).length;

  const questionsHtml = reviewData.questions.map((q, i) => {
    const userAns = reviewData.answers[i];
    const isCorrect = parseInt(userAns) === q.correct;
    return `
      <div class="review-item ${isCorrect ? 'correct' : 'wrong'}" data-correct="${isCorrect}" style="margin-bottom:16px;">
        <div class="review-header">
          <span class="review-num">${i + 1}</span>
          <span class="review-result">${isCorrect ? '✅ Đúng' : '❌ Sai — cần ôn lại!'}</span>
        </div>
        <div class="review-question">${q.text}</div>
        ${q.imageUrl ? `<div style="margin:8px 0;"><img src="${q.imageUrl}" style="max-width:100%;max-height:180px;border-radius:8px;border:1px solid var(--border);"></div>` : ''}
        <div class="review-options">
          ${q.options.map((opt, j) => `
            <div class="review-option ${j === q.correct ? 'correct-opt' : ''} ${j == userAns && !isCorrect ? 'wrong-opt' : ''}">
              <strong>${opts[j]}.</strong> ${opt}
              ${j === q.correct ? ' <span style="color:#059669;font-weight:700;">← Đáp án đúng</span>' : ''}
              ${j == userAns && !isCorrect ? ' <span style="color:#dc2626;font-weight:700;">← Em đã chọn</span>' : ''}
            </div>
          `).join('')}
        </div>
        ${!isCorrect && q.explanation ? `
          <div class="review-explanation">
            <span class="review-explain-icon">💡</span>
            <div><strong>Thầy giải thích:</strong> ${q.explanation}</div>
          </div>` : ''}
        ${!isCorrect ? `<div class="review-wrong-tip">📌 Hãy ôn lại dạng bài này để không bị sai lần sau!</div>` : ''}
      </div>
    `;
  }).join('');

  modal.innerHTML = `
    <div class="review-modal-box">
      <div class="review-modal-header">
        <div>
          <h3>📋 Bài làm của <strong>${studentName}</strong> — ${reviewData.studentClass}</h3>
          <div style="font-size:0.82rem;color:var(--text-muted);margin-top:2px;">
            ${reviewData.topicName} · ⏱️ ${Math.floor(reviewData.timeTaken/60)} phút ${reviewData.timeTaken%60} giây ·
            Điểm: <strong style="color:${reviewData.score>=8?'#059669':reviewData.score>=5?'#f59e0b':'#dc2626'}">${reviewData.score}/10</strong>
          </div>
        </div>
        <button class="review-modal-close" onclick="document.getElementById('reviewModal').remove()">✕</button>
      </div>
      <div class="review-modal-stats">
        <div class="rms-item rms-correct">✅ ${reviewData.correct} câu đúng</div>
        <div class="rms-item rms-wrong">❌ ${wrongCount} câu sai</div>
        <div class="rms-item rms-pct">📊 ${Math.round(reviewData.correct/reviewData.total*100)}% chính xác</div>
      </div>
      ${wrongCount > 0 ? `
        <div class="review-modal-warn">
          ⚠️ Em có <strong>${wrongCount} câu sai</strong> — hãy đọc kỹ phần giải thích và ôn lại nhé!
        </div>` : `
        <div class="review-modal-perfect">
          🎉 Hoàn hảo! Em trả lời đúng tất cả các câu! Thầy rất tự hào!
        </div>`}
      <div class="review-modal-filter-btns">
        <button class="btn btn-sm btn-outline" onclick="modalFilterReview('all')">📋 Tất cả (${reviewData.total})</button>
        <button class="btn btn-sm" style="background:#fee2e2;color:#991b1b;border:1.5px solid #f87171;" onclick="modalFilterReview('wrong')">❌ Câu sai (${wrongCount})</button>
        <button class="btn btn-sm" style="background:#dcfce7;color:#14532d;border:1.5px solid #4ade80;" onclick="modalFilterReview('correct')">✅ Câu đúng (${reviewData.correct})</button>
      </div>
      <div class="review-modal-body" id="reviewModalBody">
        ${questionsHtml}
      </div>
    </div>`;

  document.body.appendChild(modal);
  // MathJax render nếu có
  setTimeout(() => { if (window.MathJax && MathJax.typesetPromise) MathJax.typesetPromise([modal]); }, 100);
}

function modalFilterReview(type) {
  const items = document.querySelectorAll('#reviewModalBody .review-item');
  items.forEach(item => {
    const isCorrect = item.dataset.correct === 'true';
    if (type === 'all') item.style.display = '';
    else if (type === 'wrong') item.style.display = isCorrect ? 'none' : '';
    else if (type === 'correct') item.style.display = isCorrect ? '' : 'none';
  });
}

// ====================================================
// DEBUG HELPER — kiểm tra dữ liệu khi gặp lỗi
// ====================================================
async function debugStorage() {
  const lines = [];
  lines.push('=== DEBUG localStorage ===');
  const sets = JSON.parse(localStorage.getItem('question_sets') || '{}');
  const setIds = Object.keys(sets);
  lines.push(`question_sets: ${setIds.length} bộ đề`);
  setIds.forEach(id => {
    const s = sets[id];
    lines.push(`  • "${s.setName}" | level=${s.level} | topic=${s.topic} | id=${id}`);
  });

  const allQ = JSON.parse(localStorage.getItem('quiz_questions_v2') || '{}');
  const qSetIds = Object.keys(allQ);
  lines.push(`quiz_questions_v2: ${qSetIds.length} keys`);
  qSetIds.forEach(id => {
    lines.push(`  • setId="${id}" → ${(allQ[id]||[]).length} câu`);
  });

  if (AppState.useFirebase && AppState.db) {
    lines.push('=== DEBUG Firebase ===');
    try {
      const snap = await AppState.db.collection('question_sets').get();
      lines.push(`Firebase question_sets: ${snap.size} docs`);
      snap.docs.forEach(d => {
        const data = d.data();
        lines.push(`  • "${data.setName}" | level=${data.level} | topic=${data.topic} | id=${data.setId}`);
      });
      const qSnap = await AppState.db.collection('questions').limit(5).get();
      lines.push(`Firebase questions (sample 5): ${qSnap.size} docs`);
      qSnap.docs.forEach(d => {
        const data = d.data();
        lines.push(`  • setId=${data.setId} | topic=${data.topic} | level=${data.level}`);
      });
    } catch(e) {
      lines.push('Firebase error: ' + e.message);
    }
  } else {
    lines.push('Firebase: không kết nối');
  }

  const msg = lines.join('\n');
  console.log(msg);
  alert(msg);
}

// ====================================================
// KHỞI ĐỘNG TRANG CHỦ
// ====================================================
document.addEventListener('DOMContentLoaded', () => {
  initFirebase();
  if (AppState.auth && AppState.db) {
    AppState.auth.onAuthStateChanged(async user => {
      AppState.currentUser = user || null;
      AppState.isTeacher = false;
      if (user) {
        try {
          const tDoc = await AppState.db.collection('teachers').doc(user.uid).get();
          AppState.isTeacher = tDoc.exists;
        } catch (e) {
          AppState.isTeacher = false;
        }
      }
    });
  }
  if (document.getElementById('app')) {
    renderHome();
  }
});
