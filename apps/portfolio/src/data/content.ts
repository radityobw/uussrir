export type Locale = 'id' | 'en';

export interface ChapterContent {
  id: string;
  num: string;
  label: string;
  tag: string;
  title: string;
  subtitle: string;
  description: string;
  highlights: string[];
}

export interface PublicMaterial {
  id: string;
  grade: string;
  topic: string;
  format: string;
  summary: string;
  accessLabel: string;
}

export interface CredentialItem {
  label: string;
  title: string;
  detail: string;
}

export interface PortfolioCopy {
  nav: {
    profile: string;
    philosophy: string;
    materials: string;
    workspace: string;
    privacy: string;
    joinRoom: string;
    loginWorkspace: string;
    menuLabel: string;
    closeLabel: string;
  };
  hero: {
    badge: string;
    name: string;
    role: string;
    school: string;
    lead: string;
    rotatingPillars: string[];
    primaryCta: string;
    secondaryCta: string;
  };
  profileSection: {
    eyebrow: string;
    heading: string;
    bio: string;
    stats: Array<{ label: string; from: number; to: number; suffix?: string }>;
    credentials: CredentialItem[];
  };
  chapters: ChapterContent[];
  materialsSection: {
    eyebrow: string;
    heading: string;
    subheading: string;
    items: PublicMaterial[];
  };
  workspaceSection: {
    eyebrow: string;
    heading: string;
    subheading: string;
    cards: Array<{ title: string; tag: string; desc: string }>;
  };
  finalCta: {
    eyebrow: string;
    heading: string;
    desc: string;
    enterWorkspace: string;
    joinClass: string;
  };
  privacyModal: {
    title: string;
    subtitle: string;
    points: Array<{ label: string; text: string }>;
    close: string;
  };
}

export const PORTFOLIO_COPY: Record<Locale, PortfolioCopy> = {
  id: {
    nav: {
      profile: 'Profil',
      philosophy: 'Praktik Mengajar',
      materials: 'Materi Belajar',
      workspace: 'Ruang Kerja',
      privacy: 'Privasi Siswa',
      joinRoom: 'Gabung Kuis Kelas',
      loginWorkspace: 'Masuk Ruang Kerja',
      menuLabel: 'Jelajahi',
      closeLabel: 'Tutup',
    },
    hero: {
      badge: 'SMP Negeri 4 Kota Serang, Banten',
      name: 'Uus Sri Rahayuningsih, S.Pd.',
      role: 'Guru Bahasa Inggris (Pembina IV/a)',
      school: 'Mengajar sejak Desember 2000',
      lead: 'Ruang digital untuk menyimpan bahan ajar, menyusun Rencana Pembelajaran Mendalam, dan melaksanakan kuis kelas secara tertata bagi siswa Fase D.',
      rotatingPillars: [
        'Rencana Pembelajaran (RPM)',
        'Bahan Ajar Fase D',
        'Kuis & Ujian Live',
        'Privasi Data UU PDP',
      ],
      primaryCta: 'Pelajari Ruang Mengajar',
      secondaryCta: 'Gabung Kuis Kelas',
    },
    profileSection: {
      eyebrow: 'REKAM JEJAK PENDIDIK',
      heading: 'Mengajar Bahasa Inggris di SMP Negeri 4 Kota Serang',
      bio: 'Lulusan Universitas Pendidikan Indonesia (UPI) yang mengabdi sebagai pendidik ASN sejak Desember 2000 di SMP Negeri 4 Kota Serang (Akreditasi A, Jl. Juhdi No. 20, Kota Serang). Aktif memperbarui metode pengajaran serta asesmen bahasa Inggris bagi siswa SMP.',
      stats: [
        { label: 'ASN Sejak Tahun', from: 1990, to: 2000 },
        { label: 'Tahun Mengajar', from: 0, to: 25, suffix: '+' },
        { label: 'Alumni PKGBI', from: 2018, to: 2024 },
      ],
      credentials: [
        {
          label: 'Almamater & Unit Kerja',
          title: 'UPI & SMPN 4 Kota Serang',
          detail: 'Sarjana Pendidikan (S.Pd.) Universitas Pendidikan Indonesia; bertugas di SMP Negeri 4 Kota Serang (Akreditasi A, NPSN 20605166).',
        },
        {
          label: 'Masa Pengabdian',
          title: 'ASN Sejak Desember 2000',
          detail: 'Pangkat Pembina (IV/a), mendampingi siswa kelas VII sampai IX pada Fase D.',
        },
        {
          label: 'Program Nasional',
          title: 'Alumni PKGBI 2024',
          detail: 'Program Pengembangan Kompetensi Guru Bahasa Inggris oleh Kemendikbudristek.',
        },
        {
          label: 'Pelatihan Internasional',
          title: 'TESOL Young Learners',
          detail: 'Teaching and Assessing Young Learners bersama TESOL International & U.S. Dept. of State.',
        },
      ],
    },
    chapters: [
      {
        id: 'chapter-1',
        num: '01',
        label: 'Meja Kerja Guru',
        tag: 'Meja Kerja Guru',
        title: 'Satu Ruang Kerja untuk Seluruh Kebutuhan Mengajar',
        subtitle: 'Pengalaman Mengajar Sejak 2000 yang Tertata',
        description:
          'Seluruh perangkat ajar, daftar kelas lintas tahun ajaran, dan arsip nilai disimpan rapi dalam satu tempat agar waktu guru lebih banyak tercurah untuk siswa.',
        highlights: [
          'Penyusunan kalender akademik 1 tahun dan perangkat RPM dalam satu tempat',
          'Pengelolaan daftar rombel SMP dan kenaikan kelas lintas tahun ajaran',
          'Asisten AI membantu merangkum administrasi setelah persetujuan guru',
        ],
      },
      {
        id: 'chapter-2',
        num: '02',
        label: 'Bahan Ajar & RPM',
        tag: 'Bahan Ajar & RPM',
        title: 'Dari Materi Kelas hingga Rencana Pembelajaran Siap Cetak',
        subtitle: 'PDF, Audio Menyimak, dan Ekspor Dokumen Resmi',
        description:
          'Materi kelas disimpan berdasarkan topik pelajaran dan terhubung langsung ke penyusunan Rencana Pembelajaran Mendalam (RPM) serta Lembar Kerja Murid (LKM).',
        highlights: [
          'Ekspor RPM format PDF dan Word (.docx) lengkap dengan kop SMP Negeri 4 Kota Serang',
          'Pencarian bahan ajar berdasarkan bab, kelas, dan tujuan belajar',
          'Pemulihan dokumen terhapus melalui Tempat Sampah dan cadangan harian',
        ],
      },
      {
        id: 'chapter-3',
        num: '03',
        label: 'Interaksi Kelas',
        tag: 'Interaksi Kelas',
        title: 'Latihan Bahasa Inggris yang Tenang di Layar Kelas',
        subtitle: 'Kuis Live Smartboard, Tugas Daring, dan Latihan Lisan',
        description:
          'Siswa bergabung bersama di kelas untuk melatih empat keterampilan berbahasa Inggris tanpa tekanan teknis.',
        highlights: [
          'Masuk kuis kelas lewat QR atau PIN 6 angka di uussrir.my.id/join',
          'Simpan otomatis tiap 15 detik menjaga jawaban siswa saat koneksi lemah',
          'Penilaian esai dan rekaman berbicara memakai rubrik penilaian yang jelas',
        ],
      },
      {
        id: 'chapter-4',
        num: '04',
        label: 'Privasi Siswa',
        tag: 'Privasi Siswa',
        title: 'Melindungi Data Pribadi Siswa Menurut UU PDP',
        subtitle: 'Tanpa Kamera Pengawas dan Persetujuan Wali Murid',
        description:
          'Setiap akun siswa di bawah 18 tahun mensyaratkan catatan persetujuan orang tua/wali, dan identitas siswa disamarkan sebelum pemrosesan bantu AI.',
        highlights: [
          'Layar proyektor kelas hanya menampilkan pengatur waktu dan progres bersama',
          'Login siswa memakai NIS atau nama pengguna tanpa wajib alamat email',
          'Lampiran foto lembar jawaban dan suara ujian terhapus otomatis setelah 180 hari',
        ],
      },
      {
        id: 'chapter-5',
        num: '05',
        label: 'Pintu Masuk',
        tag: 'Pintu Masuk',
        title: 'Mulai Sesi Pelajaran Hari Ini',
        subtitle: 'Ruang Guru, Portal Siswa, dan Kuis Live Kelas',
        description:
          'Pilih pintu masuk sesuai peran Anda. Halaman operasional guru dan siswa terpisah dari halaman publik ini.',
        highlights: [
          'Ruang Kerja Guru: app.uussrir.my.id/teacher',
          'Portal Siswa: Login NIS / Username',
          'Kuis Live Kelas: uussrir.my.id/join',
        ],
      },
    ],
    materialsSection: {
      eyebrow: 'MATERI TERBUKA',
      heading: 'Contoh Bahan Ajar Bahasa Inggris SMP',
      subheading:
        'Materi yang dibagikan secara terbuka oleh Ibu Uus agar siswa dapat mengulang pelajaran di rumah.',
      items: [
        {
          id: 'mat-1',
          grade: 'Kelas 8 / Fase D',
          topic: 'Descriptive Text: People, Places, and Local Landmarks',
          format: 'PDF + Panduan Audio',
          summary: 'Ringkasan struktur teks Identification dan Description beserta daftar kosakata sifat dan contoh paragraf.',
          accessLabel: 'Pratinjau Aman',
        },
        {
          id: 'mat-2',
          grade: 'Kelas 8 / Fase D',
          topic: 'Simple Past vs Past Continuous in Storytelling',
          format: 'Lembar Kerja Interaktif',
          summary: 'Latihan membedakan kejadian lampau dan kejadian yang sedang berlangsung dalam cerita pendek.',
          accessLabel: 'Latihan Terbuka',
        },
        {
          id: 'mat-3',
          grade: 'Kelas 9 / Fase D',
          topic: 'Procedure Text & Spoken Presentation Guide',
          format: 'PDF + Rubrik Speaking',
          summary: 'Panduan menyusun teks prosedur dan kriteria penilaian kelancaran presentasi lisan siswa.',
          accessLabel: 'Unduh Bahan Ajar',
        },
      ],
    },
    workspaceSection: {
      eyebrow: 'CARA KERJA',
      heading: 'Komponen Utama Ruang Belajar',
      subheading:
        'Dibangun agar administrasi kelas lebih ringkas sementara data pribadi siswa tetap terlindungi.',
      cards: [
        {
          title: 'Layar Smartboard Kelas',
          tag: 'Kuis Live',
          desc: 'Siswa masuk lewat uussrir.my.id/join. Proyektor hanya menampilkan waktu dan jumlah peserta selesai tanpa memajang nilai rendah.',
        },
        {
          title: 'Penyusun RPM & LKM',
          tag: 'Kurikulum',
          desc: 'Menyusun jadwal 1 tahun, RPM 1 atau beberapa pertemuan, serta LKM siap cetak dalam format Word (.docx) dan PDF.',
        },
        {
          title: 'Asisten Pengolah Administrasi',
          tag: 'Bantuan Guru',
          desc: 'Membantu mencari materi dan menyiapkan draf awal, sedangkan tindakan terbit atau hapus tetap menunggu persetujuan guru.',
        },
        {
          title: 'Perlindungan Data Siswa',
          tag: 'UU PDP',
          desc: 'Aktivasi siswa di bawah umur disertai catatan persetujuan wali, mendukung login NIS, dan dilindungi cadangan harian terenkripsi.',
        },
      ],
    },
    finalCta: {
      eyebrow: 'AKSES LANGSUNG',
      heading: 'Masuk ke Ruang Belajar Digital',
      desc: 'Pilih jalur masuk sesuai peran Anda. Halaman kerja guru dan siswa terpisah penuh dari halaman publik ini.',
      enterWorkspace: 'Masuk Ruang Belajar',
      joinClass: 'Gabung Kuis / Ujian Live',
    },
    privacyModal: {
      title: 'Pusat Privasi & Kepatuhan UU PDP',
      subtitle: 'UU No. 27 Tahun 2022 tentang Pelindungan Data Pribadi',
      points: [
        {
          label: 'Persetujuan Orang Tua / Wali (Pasal 25)',
          text: 'Aktivasi akun siswa berusia di bawah 18 tahun wajib disertai catatan persetujuan orang tua atau wali yang sah.',
        },
        {
          label: 'Penyamaran Identitas Sebelum Dibantu AI (Pasal 56)',
          text: 'Nama, NIS, dan kontak siswa disamarkan menjadi kode anonim (CANDIDATE_01) sebelum pemrosesan rubrik AI, pemindaian foto, atau transkrip suara.',
        },
        {
          label: 'Tanpa Kamera Pengawas & Hapus Otomatis (Pasal 4)',
          text: 'Platform tidak memakai kamera pengawas siswa. Foto lembar jawaban kertas dan rekaman suara ujian otomatis terhapus 180 hari setelah nilai disahkan.',
        },
        {
          label: 'Hak Akses, Koreksi, dan Penghapusan (Pasal 46)',
          text: 'Orang tua atau siswa dapat meminta akses, perbaikan, maupun penghapusan data pribadi melalui kontak resmi guru.',
        },
      ],
      close: 'Tutup',
    },
  },
  en: {
    nav: {
      profile: 'Profile',
      philosophy: 'Teaching Practice',
      materials: 'Study Materials',
      workspace: 'Workspace',
      privacy: 'Student Privacy',
      joinRoom: 'Join Class (/join)',
      loginWorkspace: 'Open Workspace',
      menuLabel: 'Explore',
      closeLabel: 'Close',
    },
    hero: {
      badge: 'SMP Negeri 4 Kota Serang, Banten',
      name: 'Uus Sri Rahayuningsih, S.Pd.',
      role: 'English Educator (Pembina IV/a)',
      school: 'Teaching since December 2000',
      lead: 'A structured teaching space for organizing English handouts, preparing deep learning lesson plans, and running calm classroom quizzes for Phase D students.',
      rotatingPillars: [
        'Lesson Plans (RPM)',
        'Phase D Study Materials',
        'Live Classroom Quizzes',
        'UU PDP Student Privacy',
      ],
      primaryCta: 'Explore Teaching Practice',
      secondaryCta: 'Join Live Class',
    },
    profileSection: {
      eyebrow: 'EDUCATOR BACKGROUND',
      heading: 'Teaching English at SMP Negeri 4 Kota Serang',
      bio: 'Graduated from Universitas Pendidikan Indonesia (UPI) and serving as a civil service teacher since December 2000 at SMP Negeri 4 Kota Serang (Accredited A, Jl. Juhdi No. 20, Serang, Banten). Actively updating classroom instruction and assessment practices for junior high learners.',
      stats: [
        { label: 'ASN Since', from: 1990, to: 2000 },
        { label: 'Years Teaching', from: 0, to: 25, suffix: '+' },
        { label: 'PKGBI Alumna', from: 2018, to: 2024 },
      ],
      credentials: [
        {
          label: 'Alma Mater & School',
          title: 'UPI & SMPN 4 Kota Serang',
          detail: 'Bachelor of Education (S.Pd.), Universitas Pendidikan Indonesia; teaching at SMP Negeri 4 Kota Serang (Accredited A, NPSN 20605166).',
        },
        {
          label: 'Years of Service',
          title: 'Since December 2000',
          detail: 'Rank Pembina (IV/a), guiding Grade 7 to 9 learners across Phase D.',
        },
        {
          label: 'National Program',
          title: 'PKGBI 2024 Alumna',
          detail: 'National English Teacher Competency Development Program by the Ministry of Education.',
        },
        {
          label: 'International Training',
          title: 'TESOL Young Learners',
          detail: 'Teaching and Assessing Young Learners with TESOL International & U.S. Dept. of State.',
        },
      ],
    },
    chapters: [
      {
        id: 'chapter-1',
        num: '01',
        label: 'Teacher Desk',
        tag: 'Teacher Desk',
        title: 'One Organized Desk for Daily Classroom Work',
        subtitle: 'Steady Classroom Experience Since 2000',
        description:
          'Teaching plans, class rosters across academic years, and grade records stay arranged in one calm place so preparation takes less time.',
        highlights: [
          'Annual teaching calendar and lesson plans connected in one place',
          'Class history tracked cleanly across academic years',
          'Teacher-approved assistant tools for routine organization',
        ],
      },
      {
        id: 'chapter-2',
        num: '02',
        label: 'Materials & Lesson Plans',
        tag: 'Materials & Lesson Plans',
        title: 'From Topic Handouts to Print-Ready Lesson Plans',
        subtitle: 'PDF Handouts, Listening Audio, and Official Export',
        description:
          'Classroom materials stay sorted by chapter and flow directly into structured lesson plans and student worksheets.',
        highlights: [
          'PDF and Word (.docx) export formatted with official school letterhead',
          'Fast lookup across uploaded worksheets and chapters',
          '30-day Trash recovery and encrypted daily backups',
        ],
      },
      {
        id: 'chapter-3',
        num: '03',
        label: 'Classroom Interaction',
        tag: 'Classroom Interaction',
        title: 'Steady English Practice on the Smartboard',
        subtitle: 'Live Quizzes, Resilient Assessments, and Oral Tasks',
        description:
          'Students join in together to practice listening, reading, writing, and speaking at a measured classroom pace.',
        highlights: [
          'Join live quizzes via QR or 6-digit PIN at uussrir.my.id/join',
          '15-second auto-save keeps student answers safe on weak Wi-Fi',
          'Clear rubric feedback for written responses and oral tasks',
        ],
      },
      {
        id: 'chapter-4',
        num: '04',
        label: 'Student Privacy',
        tag: 'Student Privacy',
        title: 'Protecting Student Records Under UU PDP',
        subtitle: 'No Invasive Webcam Proctoring and Guardian Consent',
        description:
          'Minor student accounts require a recorded guardian consent entry, and student identities are masked before assisted evaluation.',
        highlights: [
          'Classroom projector displays timer and aggregate progress only',
          'Student login supports School ID (NIS) without mandatory email',
          'Exam paper photos and voice clips auto-purge after 180 days',
        ],
      },
      {
        id: 'chapter-5',
        num: '05',
        label: 'Portal Entry',
        tag: 'Portal Entry',
        title: "Ready for Today's Lesson",
        subtitle: 'Teacher Workspace, Student Portal, and Live Classroom',
        description:
          'Select your entry point below. Teacher and student portals remain isolated from this public overview.',
        highlights: [
          'Teacher Workspace: app.uussrir.my.id/teacher',
          'Student Portal: NIS / Username Login',
          'Live Classroom: uussrir.my.id/join',
        ],
      },
    ],
    materialsSection: {
      eyebrow: 'OPEN RESOURCES',
      heading: 'Sample Junior High English Materials',
      subheading:
        'Public handouts shared by Ibu Uus so students can review topics independently at home.',
      items: [
        {
          id: 'mat-1',
          grade: 'Grade 8 / Phase D',
          topic: 'Descriptive Text: People, Places, and Local Landmarks',
          format: 'PDF + Audio Guide',
          summary: 'Clear breakdown of Identification and Description paragraphs with adjective banks and model passages.',
          accessLabel: 'Read Preview',
        },
        {
          id: 'mat-2',
          grade: 'Grade 8 / Phase D',
          topic: 'Simple Past vs Past Continuous in Storytelling',
          format: 'Interactive Worksheet',
          summary: 'Guided exercises comparing completed past actions and ongoing background events in short stories.',
          accessLabel: 'Open Practice',
        },
        {
          id: 'mat-3',
          grade: 'Grade 9 / Phase D',
          topic: 'Procedure Text & Spoken Presentation Guide',
          format: 'PDF + Speaking Rubric',
          summary: 'Step-by-step procedural writing outline paired with clear oral fluency and pronunciation criteria.',
          accessLabel: 'View Resource',
        },
      ],
    },
    workspaceSection: {
      eyebrow: 'WORKSPACE STRUCTURE',
      heading: 'How the Teaching System Operates',
      subheading:
        'Designed to lighten administrative overhead while keeping junior high student records safe.',
      cards: [
        {
          title: 'Classroom Smartboard View',
          tag: 'Live Quiz',
          desc: 'Students join at uussrir.my.id/join. The projector shows timers and aggregate class progress without exposing low scores.',
        },
        {
          title: 'Lesson Plan & Worksheet Builder',
          tag: 'Curriculum',
          desc: 'Plan full-year schedules, 1-meeting or multi-meeting lesson plans, and worksheets ready to export as Word (.docx) or PDF.',
        },
        {
          title: 'Teacher-Approved Assistant',
          tag: 'Teaching Aid',
          desc: 'Helps organize materials and drafts, while publishing or deletion always waits for explicit teacher confirmation.',
        },
        {
          title: 'Student Privacy Safeguards',
          tag: 'UU PDP',
          desc: 'Guardian consent ledger for minors, optional student email via NIS login, and encrypted daily backups.',
        },
      ],
    },
    finalCta: {
      eyebrow: 'DIRECT ACCESS',
      heading: 'Enter the Digital Classroom',
      desc: 'Select your entry point below. Teacher and student portals remain separated from this public page.',
      enterWorkspace: 'Open Learning Space',
      joinClass: 'Join Live Quiz / Exam',
    },
    privacyModal: {
      title: 'Privacy Center & UU PDP Compliance',
      subtitle: 'Indonesian Law No. 27 of 2022 (Personal Data Protection)',
      points: [
        {
          label: 'Guardian Consent (Article 25)',
          text: 'Account activation for students under 18 requires a recorded parent or legal guardian consent entry.',
        },
        {
          label: 'AI Identity Masking (Article 56)',
          text: 'Student names, IDs, and contacts are masked into anonymous tokens (CANDIDATE_01) before external AI, OCR, or voice processing.',
        },
        {
          label: 'No Webcam Proctoring & 180-Day Purge (Article 4)',
          text: 'Webcam proctoring is excluded. Uploaded paper photos and oral recordings are automatically purged 180 days after grade confirmation.',
        },
        {
          label: 'Access, Correction & Deletion Rights (Article 46)',
          text: 'Parents or students may request access, correction, or deletion of personal data through the official teacher contact.',
        },
      ],
      close: 'Close',
    },
  },
};
