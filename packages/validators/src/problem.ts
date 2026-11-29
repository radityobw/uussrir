export interface ProblemErrorItem {
  field: string;
  message: string;
}

export interface ProblemDetails {
  type: string;
  title: string;
  status: number;
  detail: string;
  code: string;
  trace_id?: string;
  errors?: ProblemErrorItem[];
}

export function createProblem(params: {
  status: number;
  code: string;
  title: string;
  detail: string;
  slug?: string;
  traceId?: string;
  errors?: ProblemErrorItem[];
}): ProblemDetails {
  return {
    type: `https://uussrir.my.id/errors/${params.slug ?? params.code.toLowerCase().replace(/_/g, '-')}`,
    title: params.title,
    status: params.status,
    detail: params.detail,
    code: params.code,
    ...(params.traceId ? { trace_id: params.traceId } : {}),
    ...(params.errors?.length ? { errors: params.errors } : {}),
  };
}
