export type MaterialVisibility = 'private' | 'class' | 'link' | 'public';
export type FolderScope = 'materials' | 'forms' | 'assessments' | 'rpms';

export interface FolderItem {
  id: string;
  scope?: FolderScope;
  name: string;
  parentId: string | null;
  createdAt: string;
}

export interface MaterialItem {
  id: string;
  folderId: string | null;
  title: string;
  subject: string;
  description: string;
  contentText: string;
  visibility: MaterialVisibility;
  currentFileId: string | null;
  classIds: string[];
  ragStatus: 'idle' | 'queued' | 'indexed' | 'failed';
  updatedAt: string;
}

export interface RagCitationItem {
  chunkId: string;
  materialId: string;
  title: string;
  subject: string;
  visibility: MaterialVisibility;
  folderId: string | null;
  chunkIndex: number;
  pageNumber: number;
  snippet: string;
  rrfScore: number;
  lexicalRank: number | null;
  vectorRank: number | null;
}

export interface TrashRecordItem {
  id: string;
  entityType: 'material' | 'folder' | 'student' | 'class' | 'form' | 'rpm' | 'curriculum' | 'assessment';
  entityId: string;
  entityTitleSnapshot: string | null;
  originalLocation: string | null;
  deletionOrigin: string;
  deletedAt: string;
  purgeAt: string;
  remainingDays: number;
}

export class ApiProblemError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly extra?: unknown
  ) {
    super(message);
  }
}

export async function apiFetch<T>(url: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      credentials: 'include',
      ...init,
      headers: {
        ...(init?.body instanceof FormData || typeof init?.body !== 'string' ? {} : { 'Content-Type': 'application/json' }),
        ...(init?.headers ?? {}),
      },
    });
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw err;
    }
    throw new ApiProblemError(
      0,
      'NETWORK_UNREACHABLE',
      'Tidak dapat tersambung ke server saat ini. Periksa koneksi internet lalu coba lagi.'
    );
  }

  if (!res.ok) {
    if (res.status === 401 && !url.startsWith('/api/v1/auth/') && typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('uussrir:auth-expired'));
    }
    const errBody = (await res.json().catch(() => null)) as {
      code?: string;
      detail?: string;
      title?: string;
      errors?: unknown;
    } | null;
    throw new ApiProblemError(
      res.status,
      errBody?.code ?? 'HTTP_ERROR',
      errBody?.detail ?? errBody?.title ?? `Permintaan ke server gagal (${res.status}). Silakan coba lagi.`,
      errBody?.errors
    );
  }

  if (res.status === 204) {
    return undefined as T;
  }

  try {
    return (await res.json()) as T;
  } catch {
    throw new ApiProblemError(
      res.status,
      'INVALID_SERVER_RESPONSE',
      'Respons server tidak sesuai format. Pastikan server API aktif lalu coba lagi.'
    );
  }
}

export async function listFoldersApi(scope: FolderScope = 'materials'): Promise<FolderItem[]> {
  const qs = scope === 'materials' ? '' : `?scope=${encodeURIComponent(scope)}`;
  const data = await apiFetch<{ items: FolderItem[] }>(`/api/v1/folders${qs}`);
  return data.items;
}

export async function createFolderApi(
  name: string,
  parentId: string | null = null,
  scope: FolderScope = 'materials'
): Promise<FolderItem> {
  const data = await apiFetch<{ folder: FolderItem }>('/api/v1/folders', {
    method: 'POST',
    body: JSON.stringify({ name, parentId, ...(scope !== 'materials' ? { scope } : {}) }),
  });
  return data.folder;
}

export async function updateFolderApi(
  folderId: string,
  patch: { name?: string; parentId?: string | null }
): Promise<FolderItem> {
  const data = await apiFetch<{ folder: FolderItem }>(`/api/v1/folders/${folderId}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
  return data.folder;
}

export async function softDeleteFolderApi(folderId: string): Promise<void> {
  await apiFetch(`/api/v1/folders/${folderId}`, { method: 'DELETE' });
}

export async function listMaterialsApi(params?: {
  folderId?: string;
  visibility?: MaterialVisibility;
  q?: string;
}): Promise<MaterialItem[]> {
  const sp = new URLSearchParams();
  if (params?.folderId) sp.set('folderId', params.folderId);
  if (params?.visibility) sp.set('visibility', params.visibility);
  if (params?.q) sp.set('q', params.q);
  const qs = sp.toString();
  const data = await apiFetch<{ items: MaterialItem[] }>(`/api/v1/materials${qs ? `?${qs}` : ''}`);
  return data.items;
}

export function toLocalClickableUrl(path: string, fallbackUrl: string): string {
  if (typeof window !== 'undefined') {
    const { hostname, origin } = window.location;
    if (hostname === 'localhost' || hostname === '127.0.0.1') {
      return `${origin}${path}`;
    }
    if (hostname === 'stg-app.uussrir.my.id' && fallbackUrl.startsWith('https://uussrir.my.id')) {
      return fallbackUrl.replace('https://uussrir.my.id', 'https://stg.uussrir.my.id');
    }
  }
  return fallbackUrl;
}

export async function createMaterialApi(payload: {
  title: string;
  subject: string;
  description: string;
  folderId: string | null;
  visibility: MaterialVisibility;
  classIds?: string[];
  contentText: string;
  fileId?: string | null;
}): Promise<MaterialItem> {
  const data = await apiFetch<{ material: MaterialItem }>('/api/v1/materials', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return data.material;
}

export async function updateMaterialApi(
  materialId: string,
  patch: Partial<{
    title: string;
    subject: string;
    visibility: MaterialVisibility;
    folderId: string | null;
    description: string;
    classIds: string[];
    contentText: string;
  }>
): Promise<MaterialItem> {
  const data = await apiFetch<{ material: MaterialItem }>(`/api/v1/materials/${materialId}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
  return data.material;
}

export async function softDeleteMaterialApi(materialId: string): Promise<void> {
  await apiFetch(`/api/v1/materials/${materialId}`, { method: 'DELETE' });
}

export async function createShareLinkApi(
  materialId: string,
  accessCode?: string
): Promise<{ token?: string; shortUrl: string; appUrl: string; requiresAccessCode: boolean }> {
  return apiFetch(`/api/v1/materials/${materialId}/share-links`, {
    method: 'POST',
    body: JSON.stringify(accessCode ? { accessCode } : {}),
  });
}

export interface PublicSharedMaterial {
  id: string;
  title: string;
  subject: string;
  description: string;
  contentText: string;
}

export async function getPublicMaterialShareApi(
  token: string,
  code?: string
): Promise<{ material: PublicSharedMaterial; signedFileUrl: string | null }> {
  const qs = code ? `?code=${encodeURIComponent(code)}` : '';
  return apiFetch(`/api/v1/public/share/${encodeURIComponent(token)}${qs}`, code ? { headers: { 'x-access-code': code } } : {});
}

export async function getSignedUrlApi(materialId: string): Promise<{ url: string; filename: string }> {
  return apiFetch(`/api/v1/materials/${materialId}/signed-url`);
}

export async function initUploadApi(payload: {
  filename: string;
  mimeType: string;
  sizeBytes: number;
  category: 'pdf' | 'docx' | 'xlsx' | 'csv' | 'pptx' | 'image' | 'txt' | 'zip' | 'audio' | 'video';
}): Promise<{ fileId: string; objectKey: string; putUrl: string }> {
  return apiFetch('/api/v1/uploads/init', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function completeUploadApi(payload: {
  fileId: string;
  objectKey: string;
  sampleBase64?: string;
  extractedText?: string;
}): Promise<{ file: { id: string; scanStatus: string } }> {
  return apiFetch('/api/v1/uploads/complete', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function uploadFileToPresignedUrl(
  putUrl: string,
  file: Blob,
  contentType: string,
  fallbackFileId?: string
): Promise<void> {
  const isSameOriginLocal =
    putUrl.startsWith('/') ||
    putUrl.includes('/api/v1/local-storage/') ||
    (typeof window !== 'undefined' && putUrl.startsWith(window.location.origin));
  const mime = contentType || 'application/octet-stream';

  const sendViaSameOriginProxy = async (directStatusOrReason: string): Promise<boolean> => {
    if (isSameOriginLocal || !fallbackFileId) return false;
    let proxyRes: Response;
    try {
      proxyRes = await fetch(`/api/v1/uploads/${encodeURIComponent(fallbackFileId)}/content`, {
        method: 'PUT',
        credentials: 'include',
        headers: { 'Content-Type': mime },
        body: file,
      });
    } catch {
      throw new ApiProblemError(
        0,
        'UPLOAD_NETWORK_ERROR',
        `Gagal mengirim berkas ke penyimpanan (${directStatusOrReason}). Periksa koneksi internet lalu coba lagi.`
      );
    }
    if (proxyRes.ok) {
      return true;
    }
    const proxyErr = (await proxyRes.json().catch(() => null)) as {
      code?: string;
      detail?: string;
      title?: string;
    } | null;
    throw new ApiProblemError(
      proxyRes.status,
      proxyErr?.code ?? 'UPLOAD_PROXY_FAILED',
      proxyErr?.detail ??
      proxyErr?.title ??
      `Gagal mengirim berkas ke penyimpanan awan (${proxyRes.status}). Silakan coba lagi.`
    );
  };

  let res: Response;
  try {
    res = await fetch(putUrl, {
      method: 'PUT',
      credentials: isSameOriginLocal ? 'include' : 'omit',
      headers: { 'Content-Type': mime },
      body: file,
    });
  } catch {
    if (!isSameOriginLocal && /^http:\/\/(?:localhost|127\.0\.0\.1):9000\b/.test(putUrl)) {
      console.warn('Local MinIO storage unreachable; falling back to upload completion metadata.');
      return;
    }
    if (await sendViaSameOriginProxy('koneksi langsung terblokir')) {
      return;
    }
    throw new ApiProblemError(
      0,
      'UPLOAD_NETWORK_ERROR',
      'Gagal mengirim berkas ke penyimpanan. Periksa koneksi internet lalu coba lagi.'
    );
  }

  if (!res.ok) {
    if (await sendViaSameOriginProxy(`HTTP ${res.status}`)) {
      return;
    }
    const errBody = (await res.json().catch(() => null)) as {
      code?: string;
      detail?: string;
      title?: string;
    } | null;
    throw new ApiProblemError(
      res.status,
      errBody?.code ?? 'UPLOAD_PUT_FAILED',
      errBody?.detail ?? errBody?.title ?? `Gagal mengunggah berkas ke penyimpanan (${res.status}). Silakan coba lagi.`
    );
  }
}

export async function searchRagApi(query: string, topK = 6): Promise<RagCitationItem[]> {
  const data = await apiFetch<{ citations: RagCitationItem[] }>('/api/v1/rag/search', {
    method: 'POST',
    body: JSON.stringify({ query, topK }),
  });
  return data.citations;
}

export async function listTrashApi(
  entityType?: 'material' | 'folder' | 'student' | 'class' | 'form' | 'rpm' | 'curriculum' | 'assessment'
): Promise<TrashRecordItem[]> {
  const qs = entityType ? `?entityType=${entityType}` : '';
  const data = await apiFetch<{ items: TrashRecordItem[] }>(`/api/v1/trash${qs}`);
  return data.items;
}

export async function restoreTrashApi(
  recordId: string,
  conflictResolution: 'fail' | 'rename' | 'cancel' = 'fail'
): Promise<{ restored: boolean; restoredName?: string }> {
  return apiFetch(`/api/v1/trash/${recordId}/restore`, {
    method: 'POST',
    body: JSON.stringify({ conflictResolution }),
  });
}

export async function purgeTrashApi(recordId: string, confirmText: string): Promise<void> {
  await apiFetch(`/api/v1/trash/${recordId}/purge`, {
    method: 'DELETE',
    body: JSON.stringify({ confirmText }),
  });
}

// === Phase 2: Students, Classes, UU PDP Consent, Announcements, & Forms ===

export interface AcademicYearItem {
  id: string;
  label: string;
  semester: '1' | '2';
  isActive: boolean;
}

export interface ClassItem {
  id: string;
  academicYearId: string;
  name: string;
  gradeLevel: string;
}

export interface StudentItem {
  id: string;
  studentCode: string;
  fullName: string;
  email: string | null;
  guardianName: string | null;
  guardianContact: string | null;
  isMinor: boolean;
  accountStatus: string;
  hasActivationConsent: boolean;
  enrollments: Array<{
    id: string;
    classId: string;
    className?: string;
    academicYearLabel?: string;
    semester?: string;
    status: string;
  }>;
}

export interface AnnouncementItem {
  id: string;
  classId: string | null;
  title: string;
  body: string;
  createdAt: string;
}

export type FormPurpose = 'general' | 'survey' | 'feedback' | 'attendance' | 'event' | 'registration' | 'quiz';

export interface FormFieldItem {
  id: string;
  label: string;
  description?: string;
  type: string;
  required: boolean;
  options?: string[];
  points?: number;
  answerKey?: string | string[];
  visibleWhen?: { sourceFieldId: string; operator: string; value?: string | number | boolean } | null;
}

export interface FormGradingSummary {
  isGraded: boolean;
  earnedPoints: number;
  maxPoints: number;
  score100: number;
  correctCount: number;
  gradedCount: number;
  missingKeyCount: number;
}

export interface FormItem {
  id: string;
  folderId?: string | null;
  title: string;
  purpose: FormPurpose;
  status: 'draft' | 'published' | 'closed';
  maxSubmissions: number | null;
  submissionCount?: number;
  schemaJson: {
    description?: string;
    confirmationMessage?: string;
    fields: FormFieldItem[];
    requireParentalConsent: boolean;
    targetClassId?: string | null;
    isQuiz?: boolean;
    totalPointsTarget?: number;
    showScoreAfterSubmit?: boolean;
  };
}

export interface FormSubmissionItem {
  id: string;
  formId: string;
  answersJson: Record<string, unknown>;
  consentMeta: Record<string, unknown> | null;
  provisionedStudentId: string | null;
  approvalStatus: 'pending' | 'approved' | 'rejected';
  grading?: FormGradingSummary;
  createdAt: string;
}

export async function listAcademicYearsApi(): Promise<AcademicYearItem[]> {
  return (await apiFetch<{ items: AcademicYearItem[] }>('/api/v1/academic-years')).items;
}

export async function createAcademicYearApi(payload: {
  label: string;
  semester: '1' | '2';
  isActive: boolean;
}): Promise<AcademicYearItem> {
  return (await apiFetch<{ academicYear: AcademicYearItem }>('/api/v1/academic-years', {
    method: 'POST',
    body: JSON.stringify(payload),
  })).academicYear;
}

export async function updateAcademicYearApi(
  academicYearId: string,
  patch: Partial<{ label: string; semester: '1' | '2'; isActive: boolean }>
): Promise<AcademicYearItem> {
  return (await apiFetch<{ academicYear: AcademicYearItem }>(`/api/v1/academic-years/${academicYearId}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  })).academicYear;
}

export async function deleteAcademicYearApi(academicYearId: string): Promise<void> {
  await apiFetch(`/api/v1/academic-years/${academicYearId}`, { method: 'DELETE' });
}

export async function listClassesApi(): Promise<ClassItem[]> {
  return (await apiFetch<{ items: ClassItem[] }>('/api/v1/classes')).items;
}

export async function createClassApi(payload: {
  academicYearId: string;
  name: string;
  gradeLevel: string;
}): Promise<ClassItem> {
  return (await apiFetch<{ cls: ClassItem }>('/api/v1/classes', {
    method: 'POST',
    body: JSON.stringify(payload),
  })).cls;
}

export async function updateClassApi(
  classId: string,
  patch: Partial<{ name: string; gradeLevel: string; academicYearId: string }>
): Promise<ClassItem> {
  return (await apiFetch<{ cls: ClassItem }>(`/api/v1/classes/${classId}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  })).cls;
}

export async function softDeleteClassApi(classId: string): Promise<void> {
  await apiFetch(`/api/v1/classes/${classId}`, { method: 'DELETE' });
}

export async function listStudentsApi(): Promise<StudentItem[]> {
  return (await apiFetch<{ items: StudentItem[] }>('/api/v1/students')).items;
}

export async function createStudentApi(payload: {
  studentCode: string;
  fullName: string;
  guardianName?: string | null;
  isMinor?: boolean;
  classId?: string;
  academicYearId?: string;
}): Promise<StudentItem> {
  return (await apiFetch<{ student: StudentItem }>('/api/v1/students', {
    method: 'POST',
    body: JSON.stringify(payload),
  })).student;
}

export async function updateStudentApi(
  studentId: string,
  patch: Partial<{
    studentCode: string;
    fullName: string;
    email: string | null;
    guardianName: string | null;
    guardianContact: string | null;
    isMinor: boolean;
  }>
): Promise<StudentItem> {
  return (await apiFetch<{ student: StudentItem }>(`/api/v1/students/${studentId}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  })).student;
}

export async function softDeleteStudentApi(studentId: string): Promise<void> {
  await apiFetch(`/api/v1/students/${studentId}`, { method: 'DELETE' });
}

export interface StudentConsentItem {
  id: string;
  studentId: string;
  consentType: 'account_activation' | 'voice_assessment' | 'cross_border_ai';
  status: 'granted' | 'revoked';
  policyVersion: string;
  guardianName: string;
  guardianRelation: string;
  grantedAt: string;
  revokedAt: string | null;
}

export async function listStudentConsentsApi(studentId: string): Promise<StudentConsentItem[]> {
  return (await apiFetch<{ items: StudentConsentItem[] }>(`/api/v1/students/${studentId}/consents`)).items;
}

export async function grantStudentConsentApi(
  studentId: string,
  payload: {
    consentType: 'account_activation' | 'voice_assessment' | 'cross_border_ai';
    policyVersion: string;
    guardianName: string;
    guardianRelation: string;
  }
): Promise<void> {
  await apiFetch(`/api/v1/students/${studentId}/consents`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function revokeConsentApi(consentId: string): Promise<StudentConsentItem> {
  return (
    await apiFetch<{ consent: StudentConsentItem }>(`/api/v1/consents/${consentId}/revoke`, {
      method: 'POST',
      body: JSON.stringify({}),
    })
  ).consent;
}

export async function promoteStudentApi(
  studentId: string,
  payload: { targetClassId: string; targetAcademicYearId: string }
): Promise<void> {
  await apiFetch(`/api/v1/students/${studentId}/promote`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function issueStudentActivationApi(
  studentId: string
): Promise<{ activationToken?: string; activationUrl: string; expiresAt?: string }> {
  return apiFetch(`/api/v1/students/${studentId}/issue-activation`, { method: 'POST' });
}

export interface BulkColumnMapping {
  studentCode: number | null;
  fullName: number | null;
  className: number | null;
  academicYearLabel: number | null;
  email: number | null;
  guardianName: number | null;
  guardianRelation: number | null;
  guardianContact: number | null;
  consentStatus: number | null;
  initialPassword: number | null;
}

export interface BulkParseResultDto {
  format: 'csv' | 'xls_xml' | 'xlsx';
  headers: string[];
  totalRows: number;
  suggestedMapping: BulkColumnMapping;
  rows: string[][];
}

export interface BulkImportRowInput {
  rowNumber: number;
  studentCode: string;
  fullName: string;
  className?: string | null;
  academicYearLabel?: string | null;
  email?: string | null;
  guardianName?: string | null;
  guardianRelation?: string | null;
  guardianContact?: string | null;
  consentGranted: boolean;
  isMinor?: boolean;
  initialPassword?: string | null;
}

export interface BulkImportResultRow {
  rowNumber: number;
  studentCode: string;
  fullName: string;
  className: string | null;
  status:
  | 'created_active'
  | 'created_ready_activation'
  | 'created_profile_only'
  | 'created_pending_consent'
  | 'skipped_duplicate'
  | 'failed';
  accountStatus: string | null;
  studentId: string | null;
  activationUrl: string | null;
  temporaryPassword: string | null;
  note: string;
}

export interface BulkImportResponseDto {
  summary: {
    totalRows: number;
    createdActive: number;
    createdReadyActivation: number;
    createdProfileOnly: number;
    createdPendingConsent: number;
    skippedDuplicates: number;
    failed: number;
  };
  results: BulkImportResultRow[];
}

export async function parseStudentSpreadsheetApi(
  filename: string,
  contentBase64: string
): Promise<BulkParseResultDto> {
  return apiFetch('/api/v1/students/bulk-parse', {
    method: 'POST',
    body: JSON.stringify({ filename, contentBase64 }),
  });
}

export async function bulkImportStudentsApi(payload: {
  defaultClassId?: string | null;
  defaultAcademicYearId?: string | null;
  activationMode: 'profile_only' | 'activation_link' | 'direct_activate';
  skipExistingCodes: boolean;
  rows: BulkImportRowInput[];
}): Promise<BulkImportResponseDto> {
  return apiFetch('/api/v1/students/bulk-import', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function listAnnouncementsApi(): Promise<AnnouncementItem[]> {
  return (await apiFetch<{ items: AnnouncementItem[] }>('/api/v1/announcements')).items;
}

export async function createAnnouncementApi(payload: {
  classId: string | null;
  title: string;
  body: string;
}): Promise<AnnouncementItem> {
  return (await apiFetch<{ announcement: AnnouncementItem }>('/api/v1/announcements', {
    method: 'POST',
    body: JSON.stringify(payload),
  })).announcement;
}

export async function updateAnnouncementApi(
  announcementId: string,
  patch: Partial<{ classId: string | null; title: string; body: string }>
): Promise<AnnouncementItem> {
  return (await apiFetch<{ announcement: AnnouncementItem }>(`/api/v1/announcements/${announcementId}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  })).announcement;
}

export async function deleteAnnouncementApi(announcementId: string): Promise<void> {
  await apiFetch(`/api/v1/announcements/${announcementId}`, { method: 'DELETE' });
}

export async function getStudentOverviewApi(): Promise<{
  user?: { id: string; username: string; displayName: string; role: string };
  student?: { id: string; studentCode: string; fullName: string; accountStatus: string } | null;
  announcements: AnnouncementItem[];
  enrollments: Array<{ id: string; className?: string; academicYearLabel?: string; status: string }>;
}> {
  return apiFetch('/api/v1/student/overview');
}

export async function logoutApi(): Promise<void> {
  await apiFetch('/api/v1/auth/logout', {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

export async function listFormsApi(): Promise<FormItem[]> {
  return (await apiFetch<{ items: FormItem[] }>('/api/v1/forms')).items;
}

export async function createFormApi(payload: {
  folderId?: string | null;
  title: string;
  purpose: FormPurpose;
  status: 'draft' | 'published' | 'closed';
  maxSubmissions?: number | null;
  schema: {
    description?: string;
    confirmationMessage?: string;
    fields: FormFieldItem[];
    requireParentalConsent: boolean;
    targetClassId?: string | null;
    isQuiz?: boolean;
    totalPointsTarget?: number;
    showScoreAfterSubmit?: boolean;
  };
}): Promise<FormItem> {
  return (await apiFetch<{ form: FormItem }>('/api/v1/forms', {
    method: 'POST',
    body: JSON.stringify(payload),
  })).form;
}

export async function updateFormApi(
  formId: string,
  patch: Partial<{
    folderId: string | null;
    title: string;
    purpose: FormPurpose;
    status: 'draft' | 'published' | 'closed';
    maxSubmissions: number | null;
    schema: {
      description?: string;
      confirmationMessage?: string;
      fields: FormFieldItem[];
      requireParentalConsent: boolean;
      targetClassId?: string | null;
      isQuiz?: boolean;
      totalPointsTarget?: number;
      showScoreAfterSubmit?: boolean;
    };
  }>
): Promise<FormItem> {
  return (await apiFetch<{ form: FormItem }>(`/api/v1/forms/${formId}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  })).form;
}

export async function softDeleteFormApi(formId: string): Promise<void> {
  await apiFetch(`/api/v1/forms/${formId}`, { method: 'DELETE' });
}

export async function createFormShareLinkApi(
  formId: string,
  accessCode?: string
): Promise<{ token?: string; appUrl: string; shortUrl: string; requiresAccessCode?: boolean }> {
  return apiFetch(`/api/v1/forms/${formId}/share-links`, {
    method: 'POST',
    body: JSON.stringify(accessCode ? { accessCode } : {}),
  });
}

export async function listFormSubmissionsApi(formId: string): Promise<FormSubmissionItem[]> {
  return (await apiFetch<{ items: FormSubmissionItem[] }>(`/api/v1/forms/${formId}/submissions`)).items;
}

export async function approveFormSubmissionApi(
  formId: string,
  subId: string,
  opts?: { classId?: string }
): Promise<void> {
  await apiFetch(`/api/v1/forms/${formId}/submissions/${subId}/approve`, {
    method: 'POST',
    body: JSON.stringify(opts ?? {}),
  });
}

export async function rejectFormSubmissionApi(formId: string, subId: string): Promise<void> {
  await apiFetch(`/api/v1/forms/${formId}/submissions/${subId}/reject`, { method: 'POST' });
}

export async function getPublicFormApi(
  token: string,
  code?: string
): Promise<{
  title: string;
  purpose?: FormPurpose;
  schema: {
    description?: string;
    confirmationMessage?: string;
    fields: FormFieldItem[];
    requireParentalConsent: boolean;
    isQuiz?: boolean;
    totalPointsTarget?: number;
    showScoreAfterSubmit?: boolean;
  };
}> {
  const qs = code ? `?code=${encodeURIComponent(code)}` : '';
  const data = await apiFetch<{
    form: {
      title: string;
      purpose?: FormPurpose;
      schema: {
        description?: string;
        confirmationMessage?: string;
        fields: FormFieldItem[];
        requireParentalConsent: boolean;
        isQuiz?: boolean;
        totalPointsTarget?: number;
        showScoreAfterSubmit?: boolean;
      };
    };
  }>(`/api/v1/public/forms/${token}${qs}`);
  return data.form;
}

export async function submitPublicFormApi(
  token: string,
  payload: {
    accessCode?: string;
    answers: Record<string, unknown>;
    consent?: { guardianName: string; guardianRelation: string; agreed: boolean };
  }
): Promise<{
  submissionId: string;
  quizResult?: {
    earnedPoints: number;
    maxPoints: number;
    score100: number;
    correctCount: number;
    gradedCount: number;
  };
}> {
  return apiFetch(`/api/v1/public/forms/${token}/submit`, {
    method: 'POST',
    body: JSON.stringify({ captchaToken: 'web-client', ...payload }),
  });
}

// === Phase 3: Curriculum Repository & Branded RPM Engine ===

export interface CurriculumItemDto {
  id: string;
  subject: string;
  phase: string;
  gradeLevel: '7' | '8' | '9';
  semester: '1' | '2';
  topic: string;
  cpText: string;
  tpList: string[];
  linkedMaterialIds: string[];
  updatedAt: string;
}

export interface RpmContentDto {
  schoolName: string;
  teacherName: string;
  academicYear: string;
  phase: string;
  semester: '1' | '2';
  className: string;
  durationMinutes: number;
  meetingCount: number;
  topic: string;
  studentCharacteristics: string;
  cpText: string;
  tpList: string[];
  learningMaterials: string;
  graduateProfileDimensions: string[];
  pedagogicalPractice: string;
  learningPartnership: string;
  learningEnvironment: string;
  digitalTechnology: string;
  learningExperience: {
    opening: { durationMinutes: number; activities: string[] };
    core: { durationMinutes: number; activities: string[] };
    closing: { durationMinutes: number; activities: string[] };
  };
  assessmentPlan: string;
  reflection: string;
  resources: string[];
  linkedMaterialIds: string[];
  embeddedImageUrls: string[];
  referenceFileId?: string | null;
  referenceFileName?: string | null;
  referenceFileMime?: string | null;
  referenceFileExcerpt?: string;
  customSections: Array<{ heading: string; body: string }>;
  includeLetterhead: boolean;
  layoutPreset?: 'deep_learning_full' | 'compact_lesson_plan' | 'custom_modular';
  sectionBlocks?: Array<{
    id: string;
    key:
    | 'identity'
    | 'student_profile'
    | 'cp_tp'
    | 'materials'
    | 'pedagogy'
    | 'scenario'
    | 'worksheet'
    | 'assessment'
    | 'reflection'
    | 'custom';
    title: string;
    enabled: boolean;
    customBody?: string;
  }>;
  meetingRangeLabel?: string;
  scheduledDates?: string[];
  meetingScenarios?: Array<{
    meetingNumber: number;
    date?: string;
    focusTitle?: string;
    opening?: string[];
    core?: string[];
    closing?: string[];
  }>;
  worksheet?: {
    title?: string;
    subtitle?: string;
    studentIdentityFields?: string[];
    learningObjectives?: string[];
    materialSummary?: string;
    instructions?: string;
    activities?: Array<{
      id: string;
      title: string;
      activityType: 'reading' | 'vocabulary' | 'grammar' | 'writing' | 'speaking' | 'discussion' | 'exercise';
      instruction?: string;
      prompts?: string[];
    }>;
    reflectionPrompts?: string[];
    assessmentRubricNote?: string;
  };
  editorMode?: 'structured' | 'word_processor';
  richDocumentHtml?: string;
  richDocumentMeta?: {
    paperSize?: 'A4' | 'F4' | 'Letter';
    orientation?: 'portrait' | 'landscape';
    marginPreset?: 'normal' | 'narrow' | 'moderate' | 'wide';
    headerText?: string;
    footerText?: string;
    showPageNumbers?: boolean;
    documentCategory?: 'rpm' | 'lkm' | 'handout' | 'letter' | 'exam_sheet' | 'general';
  };
}

export interface RpmDocumentItem {
  id: string;
  folderId?: string | null;
  title: string;
  subject: string;
  gradeLevel: '7' | '8' | '9';
  semester: '1' | '2';
  standardType: 'standardized' | 'custom';
  currentVersionNumber: number;
  content: RpmContentDto;
  updatedAt: string;
}

export interface RpmVersionItem {
  id: string;
  rpmDocumentId: string;
  versionNumber: number;
  titleSnapshot: string;
  content: RpmContentDto;
  changeSummary: string;
  createdAt: string;
}

export async function listCurriculumApi(filters?: {
  gradeLevel?: string;
  semester?: string;
}): Promise<CurriculumItemDto[]> {
  const sp = new URLSearchParams();
  if (filters?.gradeLevel) sp.set('gradeLevel', filters.gradeLevel);
  if (filters?.semester) sp.set('semester', filters.semester);
  const qs = sp.toString();
  return (await apiFetch<{ items: CurriculumItemDto[] }>(`/api/v1/curriculum${qs ? `?${qs}` : ''}`)).items;
}

export async function createCurriculumApi(payload: {
  subject: string;
  phase: string;
  gradeLevel: '7' | '8' | '9';
  semester: '1' | '2';
  topic: string;
  cpText: string;
  tpList: string[];
}): Promise<CurriculumItemDto> {
  return (
    await apiFetch<{ item: CurriculumItemDto }>('/api/v1/curriculum', {
      method: 'POST',
      body: JSON.stringify(payload),
    })
  ).item;
}

export async function updateCurriculumApi(
  itemId: string,
  patch: Partial<{
    subject: string;
    phase: string;
    gradeLevel: '7' | '8' | '9';
    semester: '1' | '2';
    topic: string;
    cpText: string;
    tpList: string[];
  }>
): Promise<CurriculumItemDto> {
  return (
    await apiFetch<{ item: CurriculumItemDto }>(`/api/v1/curriculum/${itemId}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    })
  ).item;
}

export async function softDeleteCurriculumApi(itemId: string): Promise<void> {
  await apiFetch(`/api/v1/curriculum/${itemId}`, { method: 'DELETE' });
}

export async function listRpmsApi(): Promise<RpmDocumentItem[]> {
  return (await apiFetch<{ items: RpmDocumentItem[] }>('/api/v1/rpms')).items;
}

export async function createRpmApi(payload: {
  folderId?: string | null;
  title: string;
  subject: string;
  gradeLevel: '7' | '8' | '9';
  semester: '1' | '2';
  standardType: 'standardized' | 'custom';
  content: RpmContentDto;
  changeSummary: string;
}): Promise<{ rpm: RpmDocumentItem; version: RpmVersionItem }> {
  return apiFetch('/api/v1/rpms', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function updateRpmApi(
  rpmId: string,
  payload: {
    folderId?: string | null;
    title?: string;
    gradeLevel?: '7' | '8' | '9';
    semester?: '1' | '2';
    standardType?: 'standardized' | 'custom';
    content?: RpmContentDto;
    changeSummary?: string;
  }
): Promise<{ rpm: RpmDocumentItem; version?: RpmVersionItem }> {
  return apiFetch(`/api/v1/rpms/${rpmId}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export async function duplicateRpmApi(
  rpmId: string,
  payload: { title?: string; gradeLevel?: '7' | '8' | '9'; semester?: '1' | '2'; className?: string }
): Promise<{ rpm: RpmDocumentItem; version: RpmVersionItem }> {
  return apiFetch(`/api/v1/rpms/${rpmId}/duplicate`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function softDeleteRpmApi(rpmId: string): Promise<void> {
  await apiFetch(`/api/v1/rpms/${rpmId}`, { method: 'DELETE' });
}

export async function listRpmVersionsApi(rpmId: string): Promise<RpmVersionItem[]> {
  return (await apiFetch<{ items: RpmVersionItem[] }>(`/api/v1/rpms/${rpmId}/versions`)).items;
}

export async function restoreRpmVersionApi(
  rpmId: string,
  versionNumber: number
): Promise<{ rpm: RpmDocumentItem; version: RpmVersionItem }> {
  return apiFetch(`/api/v1/rpms/${rpmId}/versions/${versionNumber}/restore`, {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

export interface RpmTemplateItem {
  id: string;
  name: string;
  standardType: 'standardized' | 'custom';
  description: string;
  defaultContent: RpmContentDto;
  updatedAt: string;
}

export async function listRpmTemplatesApi(): Promise<RpmTemplateItem[]> {
  return (await apiFetch<{ items: RpmTemplateItem[] }>('/api/v1/rpm-templates')).items;
}

export async function createRpmTemplateApi(payload: {
  name: string;
  standardType: 'standardized' | 'custom';
  description: string;
  defaultContent: RpmContentDto;
}): Promise<RpmTemplateItem> {
  return (
    await apiFetch<{ template: RpmTemplateItem }>('/api/v1/rpm-templates', {
      method: 'POST',
      body: JSON.stringify(payload),
    })
  ).template;
}

export async function updateRpmTemplateApi(
  templateId: string,
  patch: Partial<{
    name: string;
    standardType: 'standardized' | 'custom';
    description: string;
    defaultContent: Partial<RpmContentDto>;
  }>
): Promise<RpmTemplateItem> {
  return (
    await apiFetch<{ template: RpmTemplateItem }>(`/api/v1/rpm-templates/${templateId}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    })
  ).template;
}

export async function deleteRpmTemplateApi(templateId: string): Promise<void> {
  await apiFetch(`/api/v1/rpm-templates/${templateId}`, { method: 'DELETE' });
}

export async function getRpmTemplateFileUrlApi(
  templateId: string,
  download = false
): Promise<{ url: string; filename: string; mimeType: string; expiresInSec: number }> {
  const qs = download ? '?download=1' : '';
  return apiFetch(`/api/v1/rpm-templates/${templateId}/file-url${qs}`);
}

export function getRpmExportUrl(
  rpmId: string,
  format: 'pdf' | 'docx' | 'html',
  letterhead: boolean,
  docPart: 'rpm' | 'lkm' | 'combined' = 'rpm',
  source: 'auto' | 'structured' | 'word' = 'auto'
): string {
  return `/api/v1/rpms/${rpmId}/export?format=${format}&letterhead=${letterhead ? '1' : '0'}&docPart=${docPart}&source=${source}`;
}

export async function importDocxToWordHtmlApi(payload: {
  filename: string;
  contentBase64: string;
}): Promise<{ html: string; plainTextPreview: string; wordCount: number; titleSuggestion: string }> {
  return apiFetch('/api/v1/rpms/import-docx', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function getRpmAssetUrlApi(
  fileId: string
): Promise<{ url: string; filename: string; mimeType: string }> {
  return apiFetch(`/api/v1/rpms/assets/${fileId}/url`);
}

export function getAcademicCalendarIcsUrl(calendarId: string): string {
  return `/api/v1/academic-calendars/${calendarId}/export.ics`;
}

export async function publishLkmToMaterialsApi(
  rpmId: string,
  payload: { classIds?: string[]; visibility?: 'class' | 'public' | 'private' }
): Promise<MaterialItem> {
  return (
    await apiFetch<{ material: MaterialItem }>(`/api/v1/rpms/${rpmId}/publish-lkm-material`, {
      method: 'POST',
      body: JSON.stringify(payload),
    })
  ).material;
}

export type CalendarWeekdayDto = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat';

export interface CalendarEventDto {
  id: string;
  date: string;
  endDate?: string | null;
  title: string;
  category: 'holiday' | 'exam' | 'school_event' | 'ramadan' | 'semester_break';
  blocksTeaching: boolean;
  source: 'kaldik_serang' | 'national_holiday' | 'embedded_doc' | 'manual';
}

export interface CalendarMeetingSlotDto {
  id: string;
  semester: '1' | '2';
  meetingNumber: number;
  weekNumber: number;
  date: string;
  dayLabel: string;
  topic: string;
  rpmId: string | null;
  meetingSpan: number;
  notes: string;
}

export interface CalendarStatsDto {
  semester1Weeks: number;
  semester2Weeks: number;
  semester1Meetings: number;
  semester2Meetings: number;
  totalMeetings: number;
  blockedDaysCount: number;
}

export interface AcademicCalendarItemDto {
  id: string;
  academicYearId: string | null;
  title: string;
  schoolName: string;
  subject: string;
  gradeLevel: '7' | '8' | '9';
  meetingsPerWeek: number;
  meetingDays: CalendarWeekdayDto[];
  semester1Start: string;
  semester1End: string;
  semester2Start: string;
  semester2End: string;
  referenceFileId: string | null;
  referenceFileName: string | null;
  referenceFileMime: string | null;
  referenceExcerpt: string;
  events: CalendarEventDto[];
  scheduleEntries: CalendarMeetingSlotDto[];
  stats: CalendarStatsDto;
  updatedAt: string;
}

export async function listAcademicCalendarsApi(): Promise<AcademicCalendarItemDto[]> {
  return (await apiFetch<{ items: AcademicCalendarItemDto[] }>('/api/v1/academic-calendars')).items;
}

export async function createAcademicCalendarApi(payload: {
  academicYearId?: string | null;
  title: string;
  schoolName?: string;
  subject?: string;
  gradeLevel: '7' | '8' | '9';
  meetingDays: CalendarWeekdayDto[];
  semester1Start: string;
  semester1End: string;
  semester2Start: string;
  semester2End: string;
  referenceFileId?: string | null;
  referenceFileName?: string | null;
  referenceFileMime?: string | null;
  referenceExcerpt?: string;
  events?: CalendarEventDto[];
}): Promise<AcademicCalendarItemDto> {
  return (
    await apiFetch<{ calendar: AcademicCalendarItemDto }>('/api/v1/academic-calendars', {
      method: 'POST',
      body: JSON.stringify(payload),
    })
  ).calendar;
}

export async function updateAcademicCalendarApi(
  calendarId: string,
  patch: Partial<{
    academicYearId: string | null;
    title: string;
    schoolName: string;
    subject: string;
    gradeLevel: '7' | '8' | '9';
    meetingDays: CalendarWeekdayDto[];
    semester1Start: string;
    semester1End: string;
    semester2Start: string;
    semester2End: string;
    referenceFileId: string | null;
    referenceFileName: string | null;
    referenceFileMime: string | null;
    referenceExcerpt: string;
    events: CalendarEventDto[];
    scheduleEntries: CalendarMeetingSlotDto[];
    regenerateSchedule: boolean;
  }>
): Promise<AcademicCalendarItemDto> {
  return (
    await apiFetch<{ calendar: AcademicCalendarItemDto }>(`/api/v1/academic-calendars/${calendarId}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    })
  ).calendar;
}

export async function deleteAcademicCalendarApi(calendarId: string): Promise<void> {
  await apiFetch(`/api/v1/academic-calendars/${calendarId}`, { method: 'DELETE' });
}

export async function getAcademicCalendarFileUrlApi(
  calendarId: string,
  download = false
): Promise<{ url: string; filename: string; mimeType: string; expiresInSec: number }> {
  const qs = download ? '?download=1' : '';
  return apiFetch(`/api/v1/academic-calendars/${calendarId}/file-url${qs}`);
}

export async function syncNationalHolidaysApi(
  years: number[] = [2026, 2027]
): Promise<{ source: 'public_api' | 'builtin_skb'; years: number[]; events: CalendarEventDto[] }> {
  return apiFetch('/api/v1/academic-calendars/sync-holidays', {
    method: 'POST',
    body: JSON.stringify({ years }),
  });
}

// === Phase 4: Assessments, Live Smartboard, Exam Runner, Gradebook & AI Safety ===

export interface StudentQuestionDto {
  id: string;
  type:
  | 'multiple_choice'
  | 'multiple_select'
  | 'true_false'
  | 'short_answer'
  | 'essay'
  | 'fill_in_blanks'
  | 'matching'
  | 'ordering'
  | 'dropdown'
  | 'numerical'
  | 'file_submission'
  | 'drag_and_drop'
  | 'image_based'
  | 'audio_based'
  | 'video_based'
  | 'listening_comprehension'
  | 'reading_comprehension'
  | 'sentence_construction'
  | 'word_arrangement'
  | 'categorization'
  | 'hotspot'
  | 'matrix'
  | 'interactive_worksheet'
  | 'speaking_response';
  prompt: string;
  points: number;
  options?: Array<{ id: string; label: string }>;
  mediaFileId?: string | null;
  maxAudioReplays?: number;
  explanation?: string;
}

export interface AssessmentItem {
  id: string;
  folderId?: string | null;
  classId?: string | null;
  academicYearId?: string | null;
  className?: string | null;
  academicYearLabel?: string | null;
  title: string;
  category: 'practice' | 'standard_quiz' | 'formal_exam';
  mode: 'practice' | 'standard' | 'strict';
  durationMinutes: number;
  maxAttempts: number;
  status: 'draft' | 'published' | 'closed';
  updatedAt: string;
}

export interface LiveSessionItem {
  id: string;
  assessmentVersionId: string;
  classId?: string | null;
  academicYearId?: string | null;
  assessmentTitle?: string;
  className?: string | null;
  academicYearLabel?: string | null;
  roomPin: string;
  pacingMode: 'student_paced' | 'instructor_paced' | 'proctor_monitor';
  projectorPrivacyMode: 'aggregate_only' | 'top5_only' | 'anonymous_nicknames';
  currentQuestionIndex: number;
  maxParticipants: number;
  isLocked: boolean;
  status: 'lobby' | 'active' | 'paused' | 'ended';
}

export interface LiveStreamSnapshot {
  view: 'control' | 'projector' | 'student';
  mode?: string;
  pacingMode?: 'student_paced' | 'instructor_paced' | 'proctor_monitor';
  sessionId: string;
  roomPin: string;
  assessmentTitle?: string;
  assessmentCategory?: string;
  assessmentMode?: string;
  className?: string | null;
  academicYearLabel?: string | null;
  status: 'lobby' | 'active' | 'paused' | 'ended';
  isLocked: boolean;
  currentQuestionIndex: number;
  totalQuestions?: number;
  currentQuestion?: StudentQuestionDto | null;
  optionDistribution?: Array<{ optionId: string; label: string; count: number; pct: number }>;
  questionHeatmap?: Array<{
    questionId: string;
    index: number;
    answeredCount: number;
    correctCount: number;
    accuracyPct: number | null;
  }>;
  topLeaderboard?: Array<{ rank: number; displayLabel: string; score: number }>;
  totalParticipants: number;
  activeCount: number;
  submittedCount: number;
  averageProgressPct?: number;
  participants?: Array<{
    attemptId: string;
    displayName: string;
    status: string;
    answeredCount: number;
    totalQuestions: number;
    integrityEventCount: number;
    kicked: boolean;
  }>;
}

export interface AttemptRuntimeState {
  attempt: {
    id: string;
    status: string;
    effectiveDeadline: string;
  };
  title: string;
  mode: 'practice' | 'standard' | 'strict';
  remainingSeconds: number;
  questions: StudentQuestionDto[];
  answers: Array<{ questionId: string; payload: unknown }>;
}

export interface GradeItemDto {
  id: string;
  title: string;
  category: string;
  maxScore: number;
}

export interface GradeEntryDto {
  id: string;
  gradeItemId: string | null;
  studentNameSnapshot: string;
  classNameSnapshot: string;
  assessmentTitleSnapshot: string;
  score: number;
  status: 'auto_draft' | 'ai_draft' | 'needs_review' | 'confirmed' | 'published';
  createdAt: string;
}

export interface GradeHistoryDto {
  id: string;
  oldScore: number | null;
  newScore: number;
  oldStatus: string | null;
  newStatus: string;
  reason: string | null;
  createdAt: string;
}

export async function listAssessmentsApi(): Promise<AssessmentItem[]> {
  return (await apiFetch<{ items: AssessmentItem[] }>('/api/v1/assessments')).items;
}

export interface AssessmentDetailDto {
  assessment: AssessmentItem;
  version: {
    id: string;
    versionNumber: number;
    questionsSnapshot: Array<StudentQuestionDto & { numericTolerance?: number; answerKey?: unknown }>;
    answerKeysSnapshot: Record<string, unknown>;
  } | null;
  attemptCount: number;
}

export async function getAssessmentDetailApi(assessmentId: string): Promise<AssessmentDetailDto> {
  return apiFetch(`/api/v1/assessments/${assessmentId}`);
}

export async function createAssessmentApi(payload: {
  folderId?: string | null;
  title: string;
  category: 'practice' | 'standard_quiz' | 'formal_exam';
  mode: 'practice' | 'standard' | 'strict';
  classId?: string | null;
  academicYearId?: string | null;
  durationMinutes: number;
  requireSeb?: boolean;
  sebConfigKeyHash?: string | null;
  questions: Array<Record<string, unknown>>;
}): Promise<{ assessment: AssessmentItem }> {
  return apiFetch('/api/v1/assessments', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function updateAssessmentApi(
  assessmentId: string,
  payload: Partial<{
    folderId: string | null;
    title: string;
    category: 'practice' | 'standard_quiz' | 'formal_exam';
    mode: 'practice' | 'standard' | 'strict';
    classId: string | null;
    academicYearId: string | null;
    durationMinutes: number;
    requireSeb: boolean;
    sebConfigKeyHash: string | null;
    questions: Array<Record<string, unknown>>;
  }>
): Promise<{ assessment: AssessmentItem }> {
  return apiFetch(`/api/v1/assessments/${assessmentId}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export interface StudentAssessmentItem {
  id: string;
  title: string;
  category: 'practice' | 'standard_quiz' | 'formal_exam';
  mode: 'practice' | 'standard' | 'strict';
  durationMinutes: number;
  classId: string | null;
  className: string | null;
  academicYearLabel: string | null;
  questionCount: number;
}

export async function listStudentAssessmentsApi(): Promise<StudentAssessmentItem[]> {
  return (await apiFetch<{ items: StudentAssessmentItem[] }>('/api/v1/student/assessments')).items;
}

export async function startStudentAttemptApi(assessmentId: string): Promise<{
  attempt: { id: string; effectiveDeadline: string; questionOrder: string[] };
  title: string;
  mode: 'practice' | 'standard' | 'strict';
  questions: StudentQuestionDto[];
}> {
  return apiFetch(`/api/v1/assessments/${assessmentId}/attempts`, {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

export async function publishAssessmentApi(assessmentId: string): Promise<{ assessment: AssessmentItem }> {
  return apiFetch(`/api/v1/assessments/${assessmentId}/publish`, { method: 'POST', body: JSON.stringify({}) });
}

export async function softDeleteAssessmentApi(assessmentId: string): Promise<void> {
  await apiFetch(`/api/v1/assessments/${assessmentId}`, { method: 'DELETE' });
}

export async function accommodateAttemptApi(attemptId: string, extraMinutes: number): Promise<void> {
  await apiFetch(`/api/v1/attempts/${attemptId}/accommodate`, {
    method: 'POST',
    body: JSON.stringify({ extraMinutes }),
  });
}

export async function listLiveSessionsApi(): Promise<LiveSessionItem[]> {
  return (await apiFetch<{ items: LiveSessionItem[] }>('/api/v1/live-sessions')).items;
}

export async function createLiveSessionApi(payload: {
  assessmentId: string;
  classId?: string | null;
  academicYearId?: string | null;
  pacingMode: 'student_paced' | 'instructor_paced' | 'proctor_monitor';
  projectorPrivacyMode: 'aggregate_only' | 'top5_only' | 'anonymous_nicknames';
}): Promise<LiveSessionItem> {
  return (
    await apiFetch<{ liveSession: LiveSessionItem }>('/api/v1/live-sessions', {
      method: 'POST',
      body: JSON.stringify(payload),
    })
  ).liveSession;
}

export async function controlLiveSessionApi(
  sessionId: string,
  action: 'start' | 'pause' | 'resume' | 'next' | 'add_time' | 'lock' | 'unlock' | 'kick' | 'end',
  extra?: { extraMinutes?: number; attemptId?: string }
): Promise<{ liveSession: LiveSessionItem }> {
  return apiFetch(`/api/v1/live-sessions/${sessionId}/control`, {
    method: 'POST',
    body: JSON.stringify({ action, ...(extra ?? {}) }),
  });
}

export async function getLiveSnapshotApi(
  sessionId: string,
  view: 'control' | 'projector' | 'student'
): Promise<LiveStreamSnapshot> {
  return apiFetch(`/api/v1/live-sessions/${sessionId}/stream?view=${view}&snapshot=1`);
}

export async function joinLiveSessionApi(payload: {
  roomPin: string;
  guestName?: string;
  captchaToken?: string;
}): Promise<{
  liveSession: LiveSessionItem;
  attempt: { id: string; effectiveDeadline: string };
  participantToken: string;
  title: string;
  mode: 'practice' | 'standard' | 'strict';
  questions: StudentQuestionDto[];
}> {
  return apiFetch('/api/v1/live-sessions/join', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function getAttemptRuntimeApi(
  attemptId: string,
  participantToken?: string
): Promise<AttemptRuntimeState> {
  return apiFetch(`/api/v1/attempts/${attemptId}`, {
    headers: participantToken ? { 'X-Participant-Token': participantToken } : {},
  });
}

export async function saveAttemptAnswersApi(
  attemptId: string,
  answers: Array<{ questionId: string; payload: unknown }>,
  participantToken?: string
): Promise<{ savedCount: number; savedAt: string }> {
  return apiFetch(`/api/v1/attempts/${attemptId}/answers`, {
    method: 'PATCH',
    headers: participantToken ? { 'X-Participant-Token': participantToken } : {},
    body: JSON.stringify({ answers }),
  });
}

export async function sendAttemptHeartbeatApi(
  attemptId: string,
  events: Array<{ eventType: string; severity: 'LOW' | 'MEDIUM' | 'HIGH' }>,
  participantToken?: string
): Promise<{ ok: boolean; totalEvents: number; capped: boolean }> {
  return apiFetch(`/api/v1/attempts/${attemptId}/heartbeat`, {
    method: 'POST',
    headers: participantToken ? { 'X-Participant-Token': participantToken } : {},
    body: JSON.stringify({ events }),
  });
}

export interface PracticeCheckResultDto {
  questionId: string;
  autoGraded: boolean;
  correct: boolean | null;
  earnedPoints: number;
  maxPoints: number;
  explanation: string | null;
}

export interface AttemptQuestionResultDto {
  questionId: string;
  prompt: string;
  type: StudentQuestionDto['type'];
  autoGraded: boolean;
  correct: boolean | null;
  earnedPoints: number;
  maxPoints: number;
  explanation: string | null;
}

export async function checkPracticeQuestionApi(
  attemptId: string,
  questionId: string,
  payload: unknown,
  participantToken?: string
): Promise<PracticeCheckResultDto> {
  return apiFetch(`/api/v1/attempts/${attemptId}/check-question`, {
    method: 'POST',
    headers: participantToken ? { 'X-Participant-Token': participantToken } : {},
    body: JSON.stringify({ questionId, payload }),
  });
}

export async function submitAttemptApi(
  attemptId: string,
  participantToken?: string
): Promise<{
  summary: {
    autoScore: number;
    maxTotalScore: number;
    pendingManualCount: number;
    questionResults?: AttemptQuestionResultDto[];
  };
}> {
  return apiFetch(`/api/v1/attempts/${attemptId}/submit`, {
    method: 'POST',
    headers: participantToken ? { 'X-Participant-Token': participantToken } : {},
    body: JSON.stringify({}),
  });
}

export async function listGradebookApi(): Promise<{ gradeItems: GradeItemDto[]; grades: GradeEntryDto[] }> {
  return apiFetch('/api/v1/gradebook');
}

export async function confirmGradeApi(
  gradeId: string,
  payload: { score: number; status: 'confirmed' | 'published'; reason: string }
): Promise<{ grade: GradeEntryDto }> {
  return apiFetch(`/api/v1/grades/${gradeId}/confirm`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function createManualGradeApi(payload: {
  studentId?: string | null;
  studentNameSnapshot?: string;
  classNameSnapshot?: string;
  assessmentTitleSnapshot: string;
  score: number;
  status: 'confirmed' | 'published';
  reason?: string;
}): Promise<{ grade: GradeEntryDto; history: GradeHistoryDto }> {
  return apiFetch('/api/v1/grades', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function deleteGradeApi(gradeId: string): Promise<void> {
  await apiFetch(`/api/v1/grades/${gradeId}`, { method: 'DELETE' });
}

export async function listGradeHistoryApi(gradeId: string): Promise<GradeHistoryDto[]> {
  return (await apiFetch<{ items: GradeHistoryDto[] }>(`/api/v1/grades/${gradeId}/history`)).items;
}

export async function listStudentPublishedGradesApi(): Promise<GradeEntryDto[]> {
  return (await apiFetch<{ items: GradeEntryDto[] }>('/api/v1/student/grades')).items;
}

export async function evaluateEssayAiApi(payload: {
  studentName?: string;
  studentCode?: string;
  essayText: string;
  rubricCriteria: Array<{ name: string; maxPoints: number; description?: string }>;
}): Promise<{
  evaluation: { totalScore: number; maxScore: number; confidenceScore: number; rationale: string; needsReview: boolean };
  pseudonymizedExcerpt: string;
  promptInjectionDetected: boolean;
}> {
  return apiFetch('/api/v1/grading/ai-evaluate', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export interface AiChatAttachmentInput {
  fileId?: string;
  filename: string;
  mimeType: string;
  kind: 'image' | 'video' | 'audio' | 'document';
  sizeBytes: number;
  extractedTextHint?: string;
}

export interface CopilotToolMetaDto {
  name: string;
  tier: 0 | 1 | 2 | 3;
  module: string;
  label: string;
  description: string;
}

export async function listAiCopilotToolsApi(): Promise<CopilotToolMetaDto[]> {
  return (await apiFetch<{ tools: CopilotToolMetaDto[] }>('/api/v1/ai/tools')).tools;
}

export async function chatAiCopilotApi(
  payload: {
    message: string;
    requestedTool?: string;
    toolArgs?: Record<string, unknown>;
    activeRoute?: string;
    style?: 'ringkas' | 'detail' | 'bilingual';
    effort?: 'Singkat' | 'Seimbang' | 'Mendalam';
    contextSources?: Array<'materials' | 'rpm' | 'grades' | 'students' | 'calendar'>;
    history?: Array<{ role: 'user' | 'assistant'; text: string }>;
    attachments?: AiChatAttachmentInput[];
  },
  options?: { signal?: AbortSignal }
): Promise<{
  status: string;
  tier: number;
  toolName?: string;
  reply: string;
  providerUsed?: string;
  providerModel?: string;
  providerFallbackNotice?: string;
  contextSourcesApplied?: string[];
  actionRoute?: string;
  mutatedModule?: string;
  impactSummary?: string;
  workflow?: { id: string; toolName: string; status: string };
  mutationSnapshot?: { id: string; targetId: string };
  attachmentsReceived?: { count: number; kinds: string[]; filenames: string[]; readableCount?: number };
}> {
  return apiFetch('/api/v1/ai/chat', {
    method: 'POST',
    signal: options?.signal,
    body: JSON.stringify(payload),
  });
}

export async function confirmAiWorkflowApi(
  workflowId: string,
  decision: 'approve' | 'cancel'
): Promise<{
  workflow: { id: string; status: string };
  reply?: string;
  actionRoute?: string;
  mutatedModule?: string;
}> {
  return apiFetch(`/api/v1/ai/workflows/${workflowId}/confirm`, {
    method: 'POST',
    body: JSON.stringify({ decision }),
  });
}

export async function undoAiMutationApi(snapshotId: string): Promise<{ undone: boolean }> {
  return apiFetch(`/api/v1/ai/mutations/${snapshotId}/undo`, {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

export interface AiChatSessionMessageDto {
  id: string;
  role: 'teacher' | 'assistant';
  text: string;
  time: string;
  statusBadge?: 'selesai' | 'butuh_izin' | 'dibatalkan' | 'perlu_cek';
  attachments?: AiChatAttachmentInput[];
  meta?: {
    tier?: number;
    toolName?: string;
    actionRoute?: string;
    impactSummary?: string;
    workflowId?: string;
    workflowStatus?: 'awaiting_confirmation' | 'completed' | 'cancelled';
    mutationSnapshotId?: string;
    undone?: boolean;
    providerNote?: string;
  };
}

export interface AiChatSessionDto {
  id: string;
  workspaceId: string;
  title: string;
  pinned: boolean;
  activeRouteHint?: string;
  messages: AiChatSessionMessageDto[];
  createdAt: string;
  updatedAt: string;
}

export async function listAiChatSessionsApi(): Promise<AiChatSessionDto[]> {
  const res = await apiFetch<{ sessions: AiChatSessionDto[] }>('/api/v1/ai/sessions');
  return res.sessions ?? [];
}

export async function createAiChatSessionApi(payload: {
  title?: string;
  pinned?: boolean;
  activeRouteHint?: string;
  messages?: AiChatSessionMessageDto[];
}): Promise<AiChatSessionDto> {
  const res = await apiFetch<{ session: AiChatSessionDto }>('/api/v1/ai/sessions', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return res.session;
}

export async function updateAiChatSessionApi(
  sessionId: string,
  payload: {
    title?: string;
    pinned?: boolean;
    activeRouteHint?: string;
    messages?: AiChatSessionMessageDto[];
  }
): Promise<AiChatSessionDto> {
  const res = await apiFetch<{ session: AiChatSessionDto }>(`/api/v1/ai/sessions/${sessionId}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
  return res.session;
}

export async function deleteAiChatSessionApi(sessionId: string): Promise<{ deleted: boolean; sessionId: string }> {
  return apiFetch(`/api/v1/ai/sessions/${sessionId}`, {
    method: 'DELETE',
  });
}

// === Phase 5: Multimodal OCR / STT Grading & 180-Day Retention ===

export interface GradingJobItemDto {
  id: string;
  jobType: 'ocr_photo' | 'stt_voice';
  sheetGroupId: string | null;
  pageOrder: number;
  piiMasked: boolean;
  extractedText: string | null;
  confidenceScore: number | null;
  status: 'pending' | 'ready' | 'needs_review' | 'finalized';
  finalizedAt: string | null;
  retentionExpiresAt: string | null;
  artifactDeletedAt: string | null;
}

export async function listGradingJobsApi(jobType?: 'ocr_photo' | 'stt_voice'): Promise<GradingJobItemDto[]> {
  const qs = jobType ? `?jobType=${jobType}` : '';
  return (await apiFetch<{ items: GradingJobItemDto[] }>(`/api/v1/grading/jobs${qs}`)).items;
}

export async function uploadOcrJobApi(payload: {
  artifactFileId: string;
  sheetGroupId?: string;
  pageOrder?: number;
  privacyMaskEnabled?: boolean;
  headerVisuallyMasked?: boolean;
  rawExtractedHint?: string;
}): Promise<{
  job: GradingJobItemDto;
  ocrPayloadSanitizedText: string;
  engineMode?: 'personal_ai' | 'school_default';
}> {
  return apiFetch('/api/v1/grading/ocr/upload', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function transcribeSttJobApi(payload: {
  artifactFileId: string;
  studentId?: string;
  language?: 'en' | 'id' | 'bilingual';
  spokenTranscriptHint?: string;
}): Promise<{ job: GradingJobItemDto; engineMode?: 'personal_ai' | 'school_default' }> {
  return apiFetch('/api/v1/grading/stt/transcribe', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function updateGradingJobTranscriptApi(
  jobId: string,
  extractedText: string
): Promise<{ job: GradingJobItemDto }> {
  return apiFetch(`/api/v1/grading/jobs/${jobId}/transcript`, {
    method: 'PATCH',
    body: JSON.stringify({ extractedText }),
  });
}

export async function finalizeGradingJobApi(
  jobId: string,
  payload: {
    score: number;
    studentNameSnapshot: string;
    classNameSnapshot: string;
    assessmentTitleSnapshot: string;
    reason: string;
  }
): Promise<{ job: GradingJobItemDto; grade: GradeEntryDto; retentionDays: number }> {
  return apiFetch(`/api/v1/grading/jobs/${jobId}/finalize`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function sweepGradingRetentionApi(nowIso?: string): Promise<{ purgedArtifactCount: number }> {
  return apiFetch('/api/v1/grading/retention/sweep', {
    method: 'POST',
    body: JSON.stringify(nowIso ? { nowIso } : {}),
  });
}

// === Phase 6: Optimistic Offline Sync & Conflict Resolution ===

export interface SyncRecordSnapshotDto {
  entityType: 'rpm' | 'material' | 'grade_note';
  entityId: string;
  version: number;
  title: string;
  contentSummary: string;
  updatedAt: string;
}

export interface SyncConflictDto {
  entityType: 'rpm' | 'material' | 'grade_note';
  entityId: string;
  baseVersion: number;
  serverVersion: number;
  serverSnapshot: SyncRecordSnapshotDto;
  clientPayload: { title: string; contentSummary: string };
}

export async function getSyncStatusApi(): Promise<{
  workspaceId: string;
  serverRevision: number;
  records: SyncRecordSnapshotDto[];
}> {
  return apiFetch('/api/v1/sync/status');
}

export async function pushOfflineSyncApi(
  mutations: Array<{
    entityType: 'rpm' | 'material' | 'grade_note';
    entityId: string;
    baseVersion: number;
    resolution?: 'fail_on_conflict' | 'client_wins' | 'server_wins';
    title: string;
    contentSummary?: string;
    clientUpdatedAt?: string;
  }>
): Promise<{
  applied: SyncRecordSnapshotDto[];
  conflicts: SyncConflictDto[];
  resolved: Array<{ entityType: string; entityId: string; version: number }>;
  serverRevision: number;
}> {
  return apiFetch('/api/v1/sync/push', {
    method: 'POST',
    body: JSON.stringify({ mutations }),
  });
}

// === Phase 5/6 Release Endpoints: Listening Media Cap, AI Batch Workflows, & Encrypted AI Providers ===

export async function requestQuestionMediaUrlApi(
  attemptId: string,
  questionId: string,
  participantToken?: string
): Promise<{ url: string; playCount: number; maxReplays: number; remainingReplays: number }> {
  return apiFetch(`/api/v1/attempts/${attemptId}/questions/${questionId}/media-url`, {
    method: 'POST',
    headers: participantToken ? { 'X-Participant-Token': participantToken } : {},
    body: JSON.stringify({}),
  });
}

export async function createAiBatchWorkflowApi(payload: {
  title: string;
  items: Array<{ toolName: string; args?: Record<string, unknown>; label?: string }>;
}): Promise<{
  status: string;
  tier: number;
  workflow: { id: string; toolName: string; status: string };
  preview: Array<{ index: number; toolName: string; label: string }>;
}> {
  return apiFetch('/api/v1/ai/workflows/batch', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export interface AiProviderConfigDto {
  id: string;
  provider: 'openai' | 'anthropic' | 'gemini' | 'openrouter' | 'local';
  maskedKey: string;
  dailyBudgetUsd: number;
  monthlyBudgetUsd: number;
  createdAt: string;
}

export async function listAiProvidersApi(): Promise<AiProviderConfigDto[]> {
  return (await apiFetch<{ items: AiProviderConfigDto[] }>('/api/v1/ai/providers')).items;
}

export async function upsertAiProviderApi(payload: {
  provider: AiProviderConfigDto['provider'];
  apiKey: string;
  dailyBudgetUsd: number;
  monthlyBudgetUsd: number;
}): Promise<AiProviderConfigDto> {
  return (
    await apiFetch<{ providerConfig: AiProviderConfigDto }>('/api/v1/ai/providers', {
      method: 'POST',
      body: JSON.stringify(payload),
    })
  ).providerConfig;
}

export async function deleteAiProviderApi(id: string): Promise<{ ok: boolean }> {
  return apiFetch(`/api/v1/ai/providers/${id}`, { method: 'DELETE' });
}

export async function testAiProviderApi(id: string): Promise<{
  ok: boolean;
  reachable: boolean;
  provider: string;
  model: string;
  statusCode?: number;
  detail: string;
}> {
  return apiFetch(`/api/v1/ai/providers/${id}/test`, {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

// === Live Dashboard Summary & Owner 2-Step Verification ===

export interface DashboardSummaryDto {
  workspaceId: string;
  counts: {
    activeMaterials: number;
    publicMaterials: number;
    activeRpms: number;
    activeAssessments: number;
    publishedAssessments: number;
    activeLiveSessions: number;
    pendingGrades: number;
    publishedGrades: number;
    activeStudents: number;
    pendingConsentStudents: number;
    pendingGradingJobs: number;
    trashItems: number;
  };
  aiQuota: {
    dailySpendUsd: number;
    dailyBudgetUsd: number;
    usagePct: number;
  };
  generatedAt: string;
}

export async function getDashboardSummaryApi(): Promise<DashboardSummaryDto> {
  return apiFetch('/api/v1/dashboard/summary');
}

export interface MaintenanceRunSummaryDto {
  ranAt: string;
  cron: string;
  triggerSource: 'cron' | 'manual' | 'ai_copilot';
  trashedPurgedCount: number;
  artifactsPurgedCount: number;
  status: 'completed';
}

export interface SystemBackupRunDto {
  id: string;
  startedAt: string;
  completedAt: string | null;
  targetBucket: string;
  objectKey: string;
  sha256Checksum: string | null;
  sizeBytes: number | null;
  status: 'running' | 'completed' | 'failed';
  restoreVerifiedAt: string | null;
}

export interface WorkspaceReadinessItemDto {
  id: string;
  title: string;
  done: boolean;
  detail: string;
  route: string;
}

export interface WorkspaceReadinessDto {
  workspaceId: string;
  completedCount: number;
  totalCount: number;
  readinessPct: number;
  items: WorkspaceReadinessItemDto[];
  checkedAt: string;
}

export interface SystemRuntimeStatusDto {
  workspaceId: string;
  databaseMode: 'persistent' | 'preview_memory';
  fileStorageMode: 'cloud_s3' | 'preview_memory';
  assetDomainMode?: 'isolated_domain' | 'cloud_endpoint' | 'preview_memory';
  aiMode: 'personal_connected' | 'school_default';
  activeAiProvider: string | null;
  aiProviderCount: number;
  mfaEnabled: boolean;
  edgeCacheEnabled: boolean;
  emailDeliveryMode: 'active' | 'preview_memory';
  captchaDriver?: 'disabled' | 'altcha' | 'turnstile';
  cacheMode?: 'shared' | 'memory';
  multimodalMode?: 'personal_ai' | 'school_default';
  maintenance?: {
    cronSchedule: string;
    cronLabel: string;
    lastRun: MaintenanceRunSummaryDto | null;
  };
  latestBackup?: SystemBackupRunDto | null;
  checkedAt: string;
}

export async function getSystemRuntimeStatusApi(): Promise<SystemRuntimeStatusDto> {
  return apiFetch('/api/v1/system/runtime-status');
}

export async function testStorageConnectionApi(): Promise<{
  ok: boolean;
  reachable: boolean;
  statusCode: number;
  errorCode: string | null;
  detail: string;
  storageMode: 'cloud_s3' | 'preview_memory';
}> {
  return apiFetch('/api/v1/system/storage/test', {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

export async function runSystemMaintenanceApi(): Promise<{
  ok: boolean;
  summary: MaintenanceRunSummaryDto;
}> {
  return apiFetch('/api/v1/system/maintenance/run', {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

export async function listSystemBackupsApi(): Promise<SystemBackupRunDto[]> {
  return (await apiFetch<{ items: SystemBackupRunDto[] }>('/api/v1/system/backups')).items;
}

export async function createBackupSnapshotApi(): Promise<{
  ok: boolean;
  backup: SystemBackupRunDto;
  summary: {
    materials: number;
    rpms: number;
    students: number;
    assessments: number;
    grades: number;
    forms: number;
  };
}> {
  return apiFetch('/api/v1/system/backups/snapshot', {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

export async function getWorkspaceReadinessApi(): Promise<WorkspaceReadinessDto> {
  return apiFetch('/api/v1/system/readiness');
}

export async function verifyBackupRestoreApi(backupId: string): Promise<{
  ok: boolean;
  verified: boolean;
  backup: SystemBackupRunDto;
  archiveType: 'workspace_snapshot' | 'pg_dump_encrypted';
  checksumMatched: boolean;
  sizeBytes: number;
  detail: string;
}> {
  return apiFetch(`/api/v1/system/backups/${backupId}/verify-restore`, {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

export async function purgePublicCacheApi(): Promise<{
  ok: boolean;
  purgedUrls: string[];
  edgeCacheEnabled: boolean;
  detail: string;
}> {
  return apiFetch('/api/v1/system/edge-cache/purge', {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

export async function testEmailDeliveryApi(recipientEmail?: string): Promise<{
  ok: boolean;
  recipient?: string;
  messageId: string;
  emailDeliveryMode: 'active' | 'preview_memory';
  detail: string;
}> {
  return apiFetch('/api/v1/system/email/test', {
    method: 'POST',
    body: JSON.stringify(recipientEmail ? { recipientEmail } : {}),
  });
}

export async function getAuthMeApi(): Promise<{
  user: {
    id: string;
    workspaceId: string;
    role: string;
    username: string;
    displayName: string;
    mfaEnabled: boolean;
  };
}> {
  return apiFetch('/api/v1/auth/me');
}

export async function setupMfaApi(): Promise<{ otpauthUri: string; recoveryCodes: string[] }> {
  return apiFetch('/api/v1/auth/mfa/setup', { method: 'POST', body: JSON.stringify({}) });
}

export async function verifyMfaApi(code: string): Promise<{ mfaEnabled: boolean }> {
  return apiFetch('/api/v1/auth/mfa/verify', {
    method: 'POST',
    body: JSON.stringify({ code }),
  });
}

export async function changePasswordApi(payload: {
  currentPassword: string;
  newPassword: string;
}): Promise<{ ok: boolean; revokedOtherSessions: boolean }> {
  return apiFetch('/api/v1/auth/change-password', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function logoutOtherSessionsApi(): Promise<{ ok: boolean; revokedOtherSessions: boolean }> {
  return apiFetch('/api/v1/auth/logout-other-sessions', {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

export async function resetStudentPasswordApi(
  studentId: string,
  newPassword?: string
): Promise<{
  ok: boolean;
  studentId: string;
  studentCode: string;
  fullName: string;
  temporaryPassword: string;
}> {
  return apiFetch(`/api/v1/students/${studentId}/reset-password`, {
    method: 'POST',
    body: JSON.stringify(newPassword ? { newPassword } : {}),
  });
}

export async function activateStudentAccountApi(
  token: string,
  payload: { password: string; email?: string | null }
): Promise<{ activated: boolean; username: string; studentId: string }> {
  return apiFetch(`/api/v1/student/activate/${encodeURIComponent(token)}`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export interface AuditLogItemDto {
  id: string;
  actorType: string;
  action: string;
  resourceType: string;
  resourceId: string | null;
  createdAt: string;
}

export async function listAuditLogsApi(): Promise<AuditLogItemDto[]> {
  return (await apiFetch<{ items: AuditLogItemDto[] }>('/api/v1/audit-logs')).items;
}

export async function generateRpmDraftApi(payload: {
  topic: string;
  gradeLevel: '7' | '8' | '9';
  semester: '1' | '2';
  className: string;
  durationMinutes: number;
  templateId?: string;
}): Promise<{
  title: string;
  draftContent: RpmContentDto;
  citations: Array<{ materialId: string; title: string; snippet: string }>;
  usedTemplateName?: string | null;
}> {
  return apiFetch('/api/v1/rpms/ai-draft', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}
