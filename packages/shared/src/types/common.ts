export type UUID = string;
export type ISODate = string; // YYYY-MM-DD
export type ISODateTime = string; // ISO 8601

export interface PaginatedResponse<T> {
  data: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface PaginationParams {
  page: number;
  pageSize: number;
}

export type Periodo = 'hoje' | 'semana' | 'mes' | 'ano' | 'personalizado';

export interface PeriodoPersonalizado {
  inicio: ISODate;
  fim: ISODate;
}

export interface ApiError {
  error: string;
  statusCode: number;
}
