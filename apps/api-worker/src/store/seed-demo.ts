import { LocalHashEmbeddingAdapter, type EmbeddingAdapter } from '@uussrir/adapters/worker';
import {
  chunkMaterialText,
  generateAnnualEnglishSchedule,
  hashPassword,
  SMPN4_SERANG_2026_2027_EVENTS,
} from '@uussrir/validators';
import { createInMemoryWorkspaceStore } from './memory-store.js';
import type { WorkspaceStore } from './types.js';

export const DEMO_WORKSPACE_ID = '00000000-0000-4000-8000-000000000010';
export const DEMO_OWNER_ID = '00000000-0000-4000-8000-000000000001';
export const DEMO_LIVE_PIN = '849217';

const demoPasswordHashCache = new Map<string, Promise<string>>();

function getCachedDemoHash(password: string, scryptCost?: number): Promise<string> {
  const key = `${scryptCost ?? 'env'}:${password}`;
  const existing = demoPasswordHashCache.get(key);
  if (existing) return existing;
  const created = hashPassword(password, scryptCost ? { cost: scryptCost } : undefined);
  demoPasswordHashCache.set(key, created);
  return created;
}

export async function createSeededDemoStore(
  embeddingsAdapter?: EmbeddingAdapter,
  options?: {
    ownerPassword?: string;
    studentPassword?: string;
    scryptCost?: number;
  }
): Promise<WorkspaceStore> {
  const embeddings = embeddingsAdapter ?? new LocalHashEmbeddingAdapter(128);
  const envOwnerPwd = typeof process !== 'undefined' ? process.env?.DEMO_OWNER_PASSWORD : undefined;
  const envStudentPwd = typeof process !== 'undefined' ? process.env?.DEMO_STUDENT_PASSWORD : undefined;
  const ownerPassword = options?.ownerPassword || envOwnerPwd || 'GuruUus!2026';
  const studentPassword = options?.studentPassword || envStudentPwd || 'Siswa8A!2026';

  const [ownerHash, studentHash] = await Promise.all([
    getCachedDemoHash(ownerPassword, options?.scryptCost),
    getCachedDemoHash(studentPassword, options?.scryptCost),
  ]);

  const store = createInMemoryWorkspaceStore([
    {
      id: DEMO_OWNER_ID,
      workspaceId: DEMO_WORKSPACE_ID,
      role: 'owner',
      username: 'uussrir',
      email: 'uus@uussrir.my.id',
      displayName: 'Uus Sri Rahayuningsih, S.Pd.',
      passwordHash: ownerHash,
      mfaEnabled: false,
      mfaSecretEnc: null,
      mfaSecretIv: null,
    },
  ]);

  const ay = await store.createAcademicYear({
    workspaceId: DEMO_WORKSPACE_ID,
    label: '2026/2027',
    semester: '1',
    isActive: true,
  });

  const [class8A, class8B] = await Promise.all([
    store.createClass({
      workspaceId: DEMO_WORKSPACE_ID,
      academicYearId: ay.id,
      name: '8A',
      gradeLevel: '8',
    }),
    store.createClass({
      workspaceId: DEMO_WORKSPACE_ID,
      academicYearId: ay.id,
      name: '8B',
      gradeLevel: '8',
    }),
  ]);

  // 3 sample students demonstrating UU PDP consent + activation + multi-class roster
  const siti = await store.createStudentProfile({
    workspaceId: DEMO_WORKSPACE_ID,
    studentCode: '20260801',
    fullName: 'Siti Aminah',
    email: null,
    guardianName: 'Hendra Wijaya',
    guardianContact: '081280001101',
    isMinor: true,
  });
  await store.grantConsent({
    workspaceId: DEMO_WORKSPACE_ID,
    studentId: siti.id,
    consentType: 'account_activation',
    policyVersion: 'v1.0-uupdp',
    guardianName: 'Hendra Wijaya',
    guardianRelation: 'Ayah Kandung',
  });
  await store.grantConsent({
    workspaceId: DEMO_WORKSPACE_ID,
    studentId: siti.id,
    consentType: 'voice_assessment',
    policyVersion: 'v1.0-uupdp',
    guardianName: 'Hendra Wijaya',
    guardianRelation: 'Ayah Kandung',
  });
  await store.activateStudentUserAccount({
    workspaceId: DEMO_WORKSPACE_ID,
    studentId: siti.id,
    passwordHash: studentHash,
  });
  await store.enrollStudent({
    workspaceId: DEMO_WORKSPACE_ID,
    studentId: siti.id,
    classId: class8A.id,
    academicYearId: ay.id,
  });

  const budi = await store.createStudentProfile({
    workspaceId: DEMO_WORKSPACE_ID,
    studentCode: '20260802',
    fullName: 'Budi Santoso',
    email: null,
    guardianName: 'Rahmat Santoso',
    guardianContact: '081280001102',
    isMinor: true,
  });
  await store.grantConsent({
    workspaceId: DEMO_WORKSPACE_ID,
    studentId: budi.id,
    consentType: 'account_activation',
    policyVersion: 'v1.0-uupdp',
    guardianName: 'Rahmat Santoso',
    guardianRelation: 'Ayah Kandung',
  });
  await store.activateStudentUserAccount({
    workspaceId: DEMO_WORKSPACE_ID,
    studentId: budi.id,
    passwordHash: studentHash,
  });
  await store.enrollStudent({
    workspaceId: DEMO_WORKSPACE_ID,
    studentId: budi.id,
    classId: class8B.id,
    academicYearId: ay.id,
  });

  await store.createStudentProfile({
    workspaceId: DEMO_WORKSPACE_ID,
    studentCode: '20260803',
    fullName: 'Dimas Pratama',
    email: null,
    guardianName: 'Rina Marlina',
    guardianContact: '081280001103',
    isMinor: true,
  });

  await store.createAnnouncement({
    workspaceId: DEMO_WORKSPACE_ID,
    classId: class8A.id,
    title: 'Jadwal Kuis Descriptive Text Kelas 8A',
    body: 'Silakan pelajari kosakata bangunan bersejarah di Banten dan gabung kuis memakai PIN ruang dari proyektor kelas.',
  });

  // Folders & indexed materials
  const folderDesc = await store.createFolder({
    workspaceId: DEMO_WORKSPACE_ID,
    parentId: null,
    name: 'Kelas 8 - Descriptive Text',
  });
  const folderBanten = await store.createFolder({
    workspaceId: DEMO_WORKSPACE_ID,
    parentId: folderDesc.id,
    name: 'Teks Deskriptif Banten',
  });
  await store.createFolder({
    workspaceId: DEMO_WORKSPACE_ID,
    parentId: null,
    name: 'Latihan Kosakata',
  });

  const seededMaterials = [
    {
      folderId: folderBanten.id,
      title: 'Descriptive Text: Masjid Agung Banten',
      subject: 'Bahasa Inggris',
      description: 'Materi publik terbuka untuk latihan membaca deskriptif Kelas 8.',
      contentText:
        'Masjid Agung Banten is a historical mosque located in Old Banten, Serang. Built in the sixteenth century, its distinctive tiered roof and tall minaret welcome visitors with calm dignity.',
      visibility: 'public' as const,
      classIds: [],
    },
    {
      folderId: folderDesc.id,
      title: 'Panduan Simple Present Tense Kelas 8A',
      subject: 'Bahasa Inggris',
      description: 'Ringkasan pola kalimat fakta dan kebiasaan sehari-hari khusus Kelas 8A.',
      contentText:
        'Simple present tense uses base verbs for I, you, we, they, and adds -s or -es for singular third-person subjects such as he, she, and it.',
      visibility: 'class' as const,
      classIds: [class8A.id],
    },
    {
      folderId: null,
      title: 'Catatan Rubrik Penilaian Speaking Pribadi',
      subject: 'Bahasa Inggris',
      description: 'Catatan internal guru untuk penilaian kelancaran berbicara siswa.',
      contentText:
        'Kriteria penilaian berbicara: pelafalan jelas, pilihan kosakata tepat, struktur kalimat runtut, dan kepercayaan diri saat presentasi.',
      visibility: 'private' as const,
      classIds: [],
    },
  ];

  const createdMaterials = [];
  for (const m of seededMaterials) {
    const mat = await store.createMaterial({
      workspaceId: DEMO_WORKSPACE_ID,
      folderId: m.folderId,
      title: m.title,
      subject: m.subject,
      description: m.description,
      contentText: m.contentText,
      visibility: m.visibility,
      classIds: m.classIds,
      currentFileId: null,
    });
    const drafts = chunkMaterialText(`${mat.title}\n\n${mat.description}\n\n${mat.contentText}`);
    if (drafts.length > 0) {
      const vectors = await embeddings.embedBatch(drafts.map((d) => d.content));
      await store.replaceMaterialChunks(
        DEMO_WORKSPACE_ID,
        mat.id,
        drafts.map((d, idx) => ({
          chunkIndex: d.chunkIndex,
          pageNumber: d.pageNumber,
          content: d.content,
          embeddingJson: vectors[idx] ?? [],
        }))
      );
      await store.updateMaterial(DEMO_WORKSPACE_ID, mat.id, {
        ragStatus: 'indexed',
        ragIndexedAt: new Date(),
      });
    }
    createdMaterials.push(mat);
  }

  // Curriculum & standardized RPM
  await store.createCurriculumItem({
    workspaceId: DEMO_WORKSPACE_ID,
    subject: 'Bahasa Inggris',
    phase: 'Fase D',
    gradeLevel: '8',
    semester: '1',
    topic: 'Descriptive Text (Historical Places)',
    cpText:
      'Pada akhir Fase D, peserta didik membaca, memirsa, dan memproduksi teks deskriptif lisan maupun tulisan dengan struktur yang runtut serta kosakata kontekstual.',
    tpList: [
      'Menemukan gagasan utama dan informasi rinci dari teks deskriptif tentang Masjid Agung Banten.',
      'Menulis teks deskriptif pendek tentang bangunan bersejarah lokal secara kolaboratif.',
    ],
    linkedMaterialIds: [createdMaterials[0].id],
  });

  await store.createRpmTemplate({
    workspaceId: DEMO_WORKSPACE_ID,
    name: 'Contoh Resmi RPM Pembelajaran Mendalam Fase D (Kemendikdasmen 2025/2026)',
    standardType: 'standardized',
    description:
      'Acuan resmi struktur RPM SMP Bahasa Inggris mencakup Identifikasi, Desain Pembelajaran (8 Dimensi Profil Lulusan), Pengalaman Belajar (Memahami, Mengaplikasi, Merefleksi), dan Asesmen.',
    defaultContent: {
      schoolName: 'SMP Negeri 4 Kota Serang',
      teacherName: 'Uus Sri Rahayuningsih, S.Pd.',
      academicYear: '2026/2027',
      phase: 'Fase D',
      semester: '1',
      className: '8A',
      durationMinutes: 80,
      meetingCount: 2,
      topic: 'Descriptive Text: Historical & Local Culture',
      studentCharacteristics: 'Peserta didik kelas 8 dengan kemampuan kosakata beragam; menyukai contoh visual budaya lokal.',
      cpText:
        'Pada akhir Fase D, peserta didik memahami gagasan utama, informasi rinci, serta memproduksi teks tulis dan lisan sederhana sesuai konteks.',
      tpList: [
        'Memahami fungsi sosial dan struktur teks deskriptif tentang tempat bersejarah.',
        'Mengaplikasikan kosakata sifat dan simple present tense dalam paragraf deskriptif pendek.',
      ],
      learningMaterials: 'Teks deskriptif lokal Banten, daftar adjective order, dan lembar latihan.',
      graduateProfileDimensions: ['Penalaran Kritis', 'Kreativitas', 'Kolaborasi', 'Komunikasi'],
      pedagogicalPractice: 'Pembelajaran Mendalam berbasis teks (Genre-Based Approach) dengan pengalaman Memahami, Mengaplikasi, Merefleksi.',
      learningPartnership: 'Diskusi berpasangan antar siswa, umpan balik teman sebaya, dan bimbingan guru.',
      learningEnvironment: 'Kelas 8 SMP Negeri 4 Kota Serang yang kondusif dengan proyektor kelas.',
      digitalTechnology: 'Bahan ajar digital kelas dan kuis interaktif.',
      learningExperience: {
        opening: {
          durationMinutes: 10,
          activities: ['Memahami konteks: salam, pertanyaan pemantik dengan gambar, dan penyampaian tujuan belajar.'],
        },
        core: {
          durationMinutes: 60,
          activities: [
            'Memahami: membaca teks model dan menganalisis struktur identifikasi serta deskripsi.',
            'Mengaplikasi: menyusun paragraf deskriptif berpasangan menggunakan daftar kata sifat.',
          ],
        },
        closing: {
          durationMinutes: 10,
          activities: ['Merefleksi: menyimpulkan pembelajaran hari ini, memberi apresiasi, dan tugas lanjutan.'],
        },
      },
      assessmentPlan: 'Asesmen formatif observasi diskusi, rubrik teks deskriptif, dan kuis kosakata.',
      reflection: 'Guru mencatat siswa yang masih memerlukan pendampingan tambahan kosakata.',
      resources: ['Buku Bahasa Inggris SMP/MTs Kurikulum Merdeka'],
      linkedMaterialIds: [],
      embeddedImageUrls: [],
      customSections: [],
      includeLetterhead: true,
    },
  });

  // Starter File Explorer folders across RPM, Formulir, and Kuis scopes
  const rpmSem1Folder = await store.createFolder({
    workspaceId: DEMO_WORKSPACE_ID,
    scope: 'rpms',
    parentId: null,
    name: 'Semester 1 (2026/2027)',
  });
  const rpmKelas8Folder = await store.createFolder({
    workspaceId: DEMO_WORKSPACE_ID,
    scope: 'rpms',
    parentId: rpmSem1Folder.id,
    name: 'Bahasa Inggris Kelas 8',
  });

  const createdRpm = await store.createRpmDocument({
    workspaceId: DEMO_WORKSPACE_ID,
    folderId: rpmKelas8Folder.id,
    title: 'RPM 01 - Descriptive Text (Historical Places)',
    subject: 'Bahasa Inggris',
    gradeLevel: '8',
    semester: '1',
    standardType: 'standardized',
    content: {
      schoolName: 'SMP Negeri 4 Kota Serang',
      teacherName: 'Uus Sri Rahayuningsih, S.Pd.',
      academicYear: '2026/2027',
      phase: 'Fase D',
      semester: '1',
      className: '8A',
      durationMinutes: 80,
      meetingCount: 1,
      meetingRangeLabel: 'Pertemuan 1 (Senin, 20 Juli 2026)',
      scheduledDates: ['2026-07-20'],
      topic: 'Descriptive Text: Historical Places in Serang',
      studentCharacteristics: 'Siswa kelas 8 dengan minat belajar visual dan diskusi kelompok.',
      cpText:
        'Pada akhir Fase D, peserta didik memahami gagasan utama dan informasi rinci dalam teks deskriptif tertulis serta memproduksi deskripsi pendek.',
      tpList: [
        'Mengidentifikasi ciri struktur Identification dan Description dalam teks deskriptif.',
        'Menyusun paragraf deskriptif pendek tentang bangunan bersejarah daerah.',
      ],
      learningMaterials: 'Teks Masjid Agung Banten, daftar kata sifat kontekstual, dan kartu kosakata.',
      graduateProfileDimensions: ['Bernalar Kritis', 'Komunikasi', 'Kolaborasi'],
      pedagogicalPractice: 'Pembelajaran berbasis teks dan diskusi berpasangan.',
      learningPartnership: 'Kolaborasi antar siswa dalam kelompok kecil dan tinjauan sejawat.',
      learningEnvironment: 'Ruang kelas inklusif dengan proyektor interaktif.',
      digitalTechnology: 'Kuis kelas live melalui perangkat siswa dan proyektor statistik anonim.',
      learningExperience: {
        opening: {
          durationMinutes: 10,
          activities: ['Salam pembuka, apersepsi foto Masjid Agung Banten, dan penyampaian tujuan belajar.'],
        },
        core: {
          durationMinutes: 60,
          activities: ['Membaca terbimbing, mencari kata sifat kunci, dan menulis draf deskripsi tempat bersejarah.'],
        },
        closing: {
          durationMinutes: 10,
          activities: ['Refleksi bersama, kuis singkat akhir pelajaran, dan umpan balik penguatan.'],
        },
      },
      assessmentPlan: 'Tes tertulis pemahaman teks deskriptif dan rubrik penyusunan paragraf.',
      reflection: 'Guru mencatat bagian kalimat simple present yang masih perlu latihan tambahan.',
      resources: ['Buku Bahasa Inggris Kelas 8 Kurikulum Merdeka', 'Modul Deskriptif Lokal Banten'],
      linkedMaterialIds: [createdMaterials[0].id],
      embeddedImageUrls: [],
      customSections: [],
      includeLetterhead: true,
      worksheet: {
        title: 'LKM 01 - Descriptive Text: Historical Places in Banten',
        subtitle: 'Bahasa Inggris Kelas 8 | SMP Negeri 4 Kota Serang',
        studentIdentityFields: ['Nama Lengkap', 'Kelas / Rombel', 'Nomor Absen', 'Tanggal'],
        learningObjectives: [
          'Menemukan kata sifat (adjectives) dalam teks deskriptif tentang Masjid Agung Banten.',
          'Menulis 1 paragraf singkat mendeskripsikan tempat bersejarah di Kota Serang.',
        ],
        materialSummary:
          'Descriptive text bertujuan menggambarkan tempat, orang, atau benda secara rinci. Strukturnya terdiri dari Identification (pengenalan topik) dan Description (ciri ukuran, warna, suasana). Gunakan Simple Present Tense.',
        instructions:
          'Bacalah teks singkat tentang Masjid Agung Banten bersama pasanganmu, lalu lengkapi latihan A, B, dan refleksi di bagian bawah lembar kerja ini.',
        activities: [
          {
            id: 'lkm-act-1',
            title: 'Bagian A: Reading & Vocabulary Check',
            activityType: 'reading',
            instruction: 'Carilah 5 kata sifat (adjectives) dari teks deskriptif dan tuliskan artinya.',
            prompts: [
              '1. Tuliskan kata sifat beserta artinya (contoh: tall = tinggi): ____________________________',
              '2. Tuliskan 2 kalimat fakta tentang Masjid Agung Banten menggunakan is / has: _______________',
            ],
          },
          {
            id: 'lkm-act-2',
            title: 'Bagian B: Guided Writing',
            activityType: 'writing',
            instruction: 'Susunlah 4 sampai 5 kalimat deskriptif tentang salah satu tempat wisata atau sekolahmu.',
            prompts: [
              'Identification (Nama & letak tempat): ____________________________________________________',
              'Description (Ciri utama & perasaanmu): ___________________________________________________',
            ],
          },
        ],
        reflectionPrompts: [
          'Tuliskan 3 kosakata baru Bahasa Inggris yang kamu kuasai hari ini!',
          'Bagian mana yang menurutmu paling mudah atau perlu dijelaskan ulang?',
        ],
        assessmentRubricNote: 'Skor maksimal 100 (Kosakata 30, Ketepatan Simple Present 35, Keruntutan Teks 35).',
      },
    },
    changeSummary: 'Rencana pembelajaran awal Tahun Ajaran 2026/2027',
    createdBy: DEMO_OWNER_ID,
  });

  const seededSchedule = generateAnnualEnglishSchedule({
    semester1Start: '2026-07-13',
    semester1End: '2026-12-18',
    semester2Start: '2027-01-04',
    semester2End: '2027-06-18',
    meetingDays: ['mon', 'thu'],
    events: SMPN4_SERANG_2026_2027_EVENTS,
  });
  if (seededSchedule.entries[0]) {
    seededSchedule.entries[0].rpmId = createdRpm.rpm.id;
    seededSchedule.entries[0].topic = 'Descriptive Text: Historical Places in Serang';
  }
  await store.createAcademicCalendar({
    workspaceId: DEMO_WORKSPACE_ID,
    academicYearId: ay.id,
    title: 'Kalender Akademik Bahasa Inggris Kelas 8 (2026/2027 - 2 Semester)',
    schoolName: 'SMP Negeri 4 Kota Serang',
    subject: 'Bahasa Inggris',
    gradeLevel: '8',
    meetingsPerWeek: 2,
    meetingDays: ['mon', 'thu'],
    semester1Start: '2026-07-13',
    semester1End: '2026-12-18',
    semester2Start: '2027-01-04',
    semester2End: '2027-06-18',
    referenceFileId: null,
    referenceFileName: null,
    referenceFileMime: null,
    referenceExcerpt:
      'Acuan Kalender Pendidikan Dindikbud Kota Serang 2026/2027: Awal masuk Senin 13 Juli 2026, akhir tahun 18 Juni 2027, 2 pertemuan Bahasa Inggris setiap minggu (Senin & Kamis).',
    events: SMPN4_SERANG_2026_2027_EVENTS,
    scheduleEntries: seededSchedule.entries,
  });

  const formRegFolder = await store.createFolder({
    workspaceId: DEMO_WORKSPACE_ID,
    scope: 'forms',
    parentId: null,
    name: 'Pendaftaran Siswa',
  });
  const formYearFolder = await store.createFolder({
    workspaceId: DEMO_WORKSPACE_ID,
    scope: 'forms',
    parentId: formRegFolder.id,
    name: 'Tahun 2026/2027',
  });
  await store.createFolder({
    workspaceId: DEMO_WORKSPACE_ID,
    scope: 'forms',
    parentId: null,
    name: 'Survei & Kegiatan Kelas',
  });

  const regForm = await store.createForm({
    workspaceId: DEMO_WORKSPACE_ID,
    folderId: formYearFolder.id,
    title: 'Formulir Pendaftaran Siswa Kelas 8A',
    purpose: 'registration',
    status: 'published',
    maxSubmissions: 60,
    schemaJson: {
      requireParentalConsent: true,
      targetClassId: class8A.id,
      fields: [
        { id: 'full_name', label: 'Nama Lengkap Siswa', type: 'short_text', required: true },
        { id: 'student_code', label: 'NIS / NISN', type: 'short_text', required: true },
        { id: 'guardian_name', label: 'Nama Orang Tua / Wali', type: 'short_text', required: true },
        { id: 'guardian_phone', label: 'Nomor WhatsApp Wali', type: 'phone', required: false },
      ],
    },
  });

  await store.createFormSubmission({
    workspaceId: DEMO_WORKSPACE_ID,
    formId: regForm.id,
    answersJson: {
      full_name: 'Nadia Kusuma',
      student_code: '20260804',
      guardian_name: 'Siti Rahmawati',
      guardian_phone: '081280001104',
    },
    consentMeta: {
      guardianName: 'Siti Rahmawati',
      guardianRelation: 'Ibu Kandung',
      agreed: true,
    },
  });
  await store.createFormSubmission({
    workspaceId: DEMO_WORKSPACE_ID,
    formId: regForm.id,
    answersJson: {
      full_name: 'Rafi Alamsyah',
      student_code: '20260805',
      guardian_name: 'Dedi Alamsyah',
      guardian_phone: '081280001105',
    },
    consentMeta: {
      guardianName: 'Dedi Alamsyah',
      guardianRelation: 'Ayah Kandung',
      agreed: true,
    },
  });

  const quizKelas8Folder = await store.createFolder({
    workspaceId: DEMO_WORKSPACE_ID,
    scope: 'assessments',
    parentId: null,
    name: 'Kelas 8',
  });
  const quizDescFolder = await store.createFolder({
    workspaceId: DEMO_WORKSPACE_ID,
    scope: 'assessments',
    parentId: quizKelas8Folder.id,
    name: 'Descriptive Text',
  });

  // Published Assessment + Active Live Session PIN 849217
  const createdAss = await store.createAssessment({
    workspaceId: DEMO_WORKSPACE_ID,
    folderId: quizDescFolder.id,
    classId: class8A.id,
    academicYearId: ay.id,
    title: 'Kuis Harian Descriptive Text Kelas 8A',
    category: 'standard_quiz',
    mode: 'standard',
    durationMinutes: 25,
    startAt: null,
    endAt: null,
    maxAttempts: 2,
    requireSeb: false,
    sebConfigKeyHash: null,
    questions: [
      {
        id: 'q1',
        type: 'multiple_choice',
        prompt: 'Choose the correct simple present verb: The minaret ___ tall above Old Banten.',
        points: 50,
        numericTolerance: 0,
        options: [
          { id: 'a', label: 'stand' },
          { id: 'b', label: 'stands' },
          { id: 'c', label: 'standing' },
        ],
        answerKey: 'b',
        explanation: 'Singular subject "The minaret" takes -s in simple present tense.',
      },
      {
        id: 'q2',
        type: 'true_false',
        prompt: 'A descriptive text describes specific characteristics of a place or person.',
        points: 25,
        numericTolerance: 0,
        answerKey: 'true',
      },
      {
        id: 'q3',
        type: 'essay',
        prompt: 'Write two short sentences describing your favorite room at school.',
        points: 25,
        numericTolerance: 0,
      },
    ],
  });
  const publishedAss = await store.publishAssessment(DEMO_WORKSPACE_ID, createdAss.assessment.id);
  const live = await store.createLiveSession({
    workspaceId: DEMO_WORKSPACE_ID,
    assessmentVersionId: publishedAss?.version.id ?? createdAss.version.id,
    classId: class8A.id,
    academicYearId: ay.id,
    hostUserId: DEMO_OWNER_ID,
    roomPin: DEMO_LIVE_PIN,
    pacingMode: 'instructor_paced',
    projectorPrivacyMode: 'aggregate_only',
    maxParticipants: 120,
  });
  await store.updateLiveSession(DEMO_WORKSPACE_ID, live.id, {
    status: 'active',
    startedAt: new Date(),
  });

  // Published Duolingo-style interactive practice assessment for Class 8A
  const interactivePractice = await store.createAssessment({
    workspaceId: DEMO_WORKSPACE_ID,
    folderId: quizDescFolder.id,
    classId: class8A.id,
    academicYearId: ay.id,
    title: 'Latihan Interaktif Bahasa Inggris Kelas 8A (Ala Duolingo)',
    category: 'practice',
    mode: 'practice',
    durationMinutes: 20,
    startAt: null,
    endAt: null,
    maxAttempts: 5,
    requireSeb: false,
    sebConfigKeyHash: null,
    questions: [
      {
        id: 'iq1',
        type: 'word_arrangement',
        prompt: 'Susun kata berikut menjadi kalimat Bahasa Inggris yang benar:',
        points: 20,
        numericTolerance: 0,
        options: [
          { id: 'w1', label: 'Agung' },
          { id: 'w2', label: 'is' },
          { id: 'w3', label: 'historic' },
          { id: 'w4', label: 'mosque' },
          { id: 'w5', label: 'a' },
          { id: 'w6', label: 'Banten' },
          { id: 'w7', label: 'Masjid' },
        ],
        answerKey: ['Masjid', 'Agung', 'Banten', 'is', 'a', 'historic', 'mosque'],
        explanation: 'Subjek "Masjid Agung Banten" diikuti kata kerja bantu "is" lalu frasa benda "a historic mosque".',
      },
      {
        id: 'iq2',
        type: 'matching',
        prompt: 'Pasangkan kosakata Bahasa Inggris dengan artinya:',
        points: 20,
        numericTolerance: 0,
        options: [
          { id: 'L:p1', label: 'Tall' },
          { id: 'L:p2', label: 'Clean' },
          { id: 'L:p3', label: 'Quiet' },
          { id: 'R:1', label: 'Bersih' },
          { id: 'R:2', label: 'Tenang' },
          { id: 'R:3', label: 'Tinggi' },
        ],
        answerKey: { 'L:p1': 'Tinggi', 'L:p2': 'Bersih', 'L:p3': 'Tenang' },
        explanation: 'Tall berarti tinggi, clean berarti bersih, dan quiet berarti tenang.',
      },
      {
        id: 'iq3',
        type: 'ordering',
        prompt: 'Urutkan struktur Descriptive Text dari awal sampai akhir:',
        points: 20,
        numericTolerance: 0,
        options: [
          { id: 'ord_1', label: 'Description' },
          { id: 'ord_2', label: 'Conclusion' },
          { id: 'ord_3', label: 'Identification' },
        ],
        answerKey: ['Identification', 'Description', 'Conclusion'],
        explanation: 'Teks deskriptif diawali pengenalan objek (Identification), ciri rinci (Description), lalu penutup.',
      },
      {
        id: 'iq4',
        type: 'fill_in_blanks',
        prompt: 'She ___ English every Tuesday morning.',
        points: 20,
        numericTolerance: 0,
        answerKey: 'studies',
        explanation: 'Subjek tunggal "She" pada Simple Present mengubah "study" menjadi "studies".',
      },
      {
        id: 'iq5',
        type: 'multiple_choice',
        prompt: 'Which word is an adjective describing a place?',
        points: 20,
        numericTolerance: 0,
        options: [
          { id: 'a', label: 'peaceful' },
          { id: 'b', label: 'quickly' },
          { id: 'c', label: 'tomorrow' },
        ],
        answerKey: 'a',
        explanation: '"Peaceful" adalah kata sifat (adjective) untuk menggambarkan suasana tempat.',
      },
    ],
  });
  await store.publishAssessment(DEMO_WORKSPACE_ID, interactivePractice.assessment.id);

  // Grade items: 1 pending confirmation (auto_draft) + 1 published to Student Portal
  const giPending = await store.createGradeItem({
    workspaceId: DEMO_WORKSPACE_ID,
    classId: class8A.id,
    assessmentId: createdAss.assessment.id,
    title: 'Kuis Harian Descriptive Text Kelas 8A',
    category: 'quiz',
    weight: 1,
    maxScore: 100,
  });
  await store.upsertGradeFromAttempt({
    workspaceId: DEMO_WORKSPACE_ID,
    gradeItemId: giPending.id,
    studentId: siti.id,
    studentNameSnapshot: siti.fullName,
    classNameSnapshot: class8A.name,
    assessmentTitleSnapshot: giPending.title,
    score: 88,
    status: 'auto_draft',
  });

  const giPublished = await store.createGradeItem({
    workspaceId: DEMO_WORKSPACE_ID,
    classId: class8A.id,
    assessmentId: null,
    title: 'Tugas Paragraf Wisata Serang',
    category: 'task',
    weight: 1,
    maxScore: 100,
  });
  const pubGrade = await store.upsertGradeFromAttempt({
    workspaceId: DEMO_WORKSPACE_ID,
    gradeItemId: giPublished.id,
    studentId: siti.id,
    studentNameSnapshot: siti.fullName,
    classNameSnapshot: class8A.name,
    assessmentTitleSnapshot: giPublished.title,
    score: 92,
    status: 'confirmed',
  });
  await store.confirmOrPublishGrade({
    workspaceId: DEMO_WORKSPACE_ID,
    gradeId: pubGrade.id,
    score: 92,
    status: 'published',
    actorId: DEMO_OWNER_ID,
    reason: 'Penilaian tugas tertulis selesai',
  });

  return store;
}
