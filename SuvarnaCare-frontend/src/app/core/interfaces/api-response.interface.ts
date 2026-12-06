export interface PaginationMetadata {
  total: number;
  start: number;
  pageSize: number;
  page: number;
  totalPages: number;
}

export interface ApiResponse<T> {
  success: boolean;
  message: string;
  data: T;
  pagination?: PaginationMetadata;
  timestamp: string;
  databaseConnected: boolean;
}

export interface ServiceHealthStatus {
  service: string;
  modules?: string[];
  status: 'UP' | 'DOWN' | 'CONNECTING';
  database?: string;
  databaseConnected: boolean;
  connections?: {
    mysql?: { connected?: boolean; mode?: string };
    scheduler?: { isRunning?: boolean };
    whatsapp?: { mode?: string; configured?: boolean };
  };
  timestamp: string;
}

export interface DatabaseConnectionStatus {
  patientService: boolean;
  reminderService: boolean;
  sqlServerConnected: boolean;
  lastChecked: Date;
}
