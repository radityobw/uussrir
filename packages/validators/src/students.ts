import { z } from 'zod';

export const CreateAcademicYearSchema = z.object({
  label: z.string().trim().min(4).max(32),
  semester: z.enum(['1', '2']),
  isActive: z.boolean().optional().default(true),
});

export const CreateClassSchema = z.object({
  academicYearId: z.string().uuid(),
  name: z.string().trim().min(1).max(40),
  gradeLevel: z.string().trim().min(1).max(16),
});

export const CreateStudentSchema = z.object({
  studentCode: z.string().trim().min(3).max(40),
  fullName: z.string().trim().min(2).max(120),
  email: z.string().trim().email().nullable().optional().default(null),
  guardianName: z.string().trim().min(2).max(120).nullable().optional().default(null),
  guardianContact: z.string().trim().min(5).max(80).nullable().optional().default(null),
  isMinor: z.boolean().optional().default(true),
  classId: z.string().uuid().optional(),
  academicYearId: z.string().uuid().optional(),
});

export const EnrollStudentSchema = z.object({
  classId: z.string().uuid(),
  academicYearId: z.string().uuid(),
});

export const PromoteStudentSchema = z.object({
  targetClassId: z.string().uuid(),
  targetAcademicYearId: z.string().uuid(),
});

export const ConsentRevokeSchema = z.object({
  reason: z.string().trim().max(300).optional(),
});

export const ActivateStudentAccountSchema = z.object({
  password: z.string().min(6).max(200),
  email: z.string().trim().email().nullable().optional(),
});

export const CreateAnnouncementSchema = z.object({
  classId: z.string().uuid().nullable().optional().default(null),
  title: z.string().trim().min(2).max(200),
  body: z.string().trim().min(2).max(4000),
});

export const UpdateAcademicYearSchema = z.object({
  label: z.string().trim().min(4).max(32).optional(),
  semester: z.enum(['1', '2']).optional(),
  isActive: z.boolean().optional(),
});

export const UpdateClassSchema = z.object({
  name: z.string().trim().min(1).max(40).optional(),
  gradeLevel: z.string().trim().min(1).max(16).optional(),
  academicYearId: z.string().uuid().optional(),
});

export const UpdateStudentSchema = z.object({
  studentCode: z.string().trim().min(3).max(40).optional(),
  fullName: z.string().trim().min(2).max(120).optional(),
  email: z.string().trim().email().nullable().optional(),
  guardianName: z.string().trim().min(2).max(120).nullable().optional(),
  guardianContact: z.string().trim().min(5).max(80).nullable().optional(),
  isMinor: z.boolean().optional(),
});

export const UpdateAnnouncementSchema = z.object({
  classId: z.string().uuid().nullable().optional(),
  title: z.string().trim().min(2).max(200).optional(),
  body: z.string().trim().min(2).max(4000).optional(),
});

export const BulkStudentImportRowSchema = z.object({
  rowNumber: z.number().int().min(1).max(10000),
  studentCode: z.string().trim().max(40),
  fullName: z.string().trim().max(120),
  className: z.string().trim().max(60).nullable().optional().default(null),
  academicYearLabel: z.string().trim().max(40).nullable().optional().default(null),
  email: z.string().trim().max(160).nullable().optional().default(null),
  guardianName: z.string().trim().max(120).nullable().optional().default(null),
  guardianRelation: z.string().trim().max(60).nullable().optional().default(null),
  guardianContact: z.string().trim().max(80).nullable().optional().default(null),
  consentGranted: z.boolean().optional().default(false),
  isMinor: z.boolean().optional().default(true),
  initialPassword: z.string().max(120).nullable().optional().default(null),
});

export const BulkStudentImportSchema = z.object({
  defaultClassId: z.string().uuid().nullable().optional().default(null),
  defaultAcademicYearId: z.string().uuid().nullable().optional().default(null),
  activationMode: z
    .enum(['profile_only', 'activation_link', 'direct_activate'])
    .optional()
    .default('activation_link'),
  skipExistingCodes: z.boolean().optional().default(true),
  rows: z.array(BulkStudentImportRowSchema).min(1).max(500),
});

export type BulkStudentImportRow = z.infer<typeof BulkStudentImportRowSchema>;
