export type Tab =
  | "inicio"
  | "google"
  | "whatsapp"
  | "economia"
  | "nequi"
  | "cedula"
  | "ponal"
  | "movilidad"
  | "concesionario"
  | "inventario"
  | "configuracion";

export type Message = { type: "success" | "error"; text: string };

export type Transaction = {
  id: string;
  tipo: string;
  monto: number;
  detalle: string;
  createdAt: string;
};

export type VehicleInvoice = {
  id: string;
  tipo: "SOAT" | "TECNOMECANICA";
  amount: number;
  validUntil: string;
  createdAt: string;
  vehicle: {
    placa: string;
    marca: string;
    modelo: string;
  };
};

export type Citizen = {
  id: string;
  phoneNumber?: string | null;
  nuip: string;
  nombres: string;
  apellidos: string;
  robloxUsername: string;
  robloxAvatarUrl: string;
  fechaNacimiento: string;
  lugarNacimiento: string;
  estatura: string;
  rh: string;
  sexo: string;
  expedicion: string;
  fechaExpiracion?: string;
  efectivo: number;
  banco: number;
  bankCardType?: "DEBIT" | "CREDIT";
  multas: number;
  createdAt: string;
  transacciones: Transaction[];
  // Los rellena el GET de /api/citizen con lo que generan los paneles
  registros?: PanelRecord[];
  licencias?: PanelLicense[];
  vehiculos?: PanelVehicle[];
  inventario?: InventoryItem[];
  casos?: PanelCase[];
};

export type ChatSummary = {
  id: string;
  kind: "direct" | "group";
  phoneNumber: string | null;
  name: string;
  photo?: string | null;
  description?: string;
  muted?: boolean;
  members?: string[];
  memberDetails?: { id: string; name: string; photo?: string | null }[];
  lastMessage: { body: string; createdAt: string; senderId: string } | null;
  updatedAt: string;
};

export type ChatMessage = {
  id: string;
  body: string;
  createdAt: string;
  senderId: string;
  senderName: string;
};

export type WhatsAppProfile = {
  name: string;
  description: string;
  photo: string | null;
};

export type InventoryItem = {
  id: number;
  nombre: string;
  emoji: string;
  descripcion: string;
  cantidad: number;
};

export type CitizenForm = {
  nuip: string;
  robloxUsername: string;
  apellidos: string;
  nombres: string;
  fechaNacimiento: string;
  lugarNacimiento: string;
  estatura: string;
  rh: string;
  sexo: string;
  expedicion: string;
};

export type ApiResponse = {
  citizen?: Citizen;
  invoices?: VehicleInvoice[];
  sanciones?: SanctionEntry[];
  activeCharacter?: 1 | 2;
  hasSecondCharacter?: boolean;
  error?: string;
};

export type BankAction = "transferir" | "retirar" | "consignar";

export type CitizenCardData = Pick<
  Citizen,
  | "nuip"
  | "nombres"
  | "apellidos"
  | "robloxUsername"
  | "robloxAvatarUrl"
  | "fechaNacimiento"
  | "lugarNacimiento"
  | "estatura"
  | "rh"
  | "sexo"
  | "expedicion"
  | "fechaExpiracion"
> & { createdAt?: string };

/* ---------- Paneles institucionales ---------- */

export type PanelId =
  | "ponal"
  | "movilidad"
  | "corte"
  | "admin"
  | "fiscalia"
  | "fiscaliaMando"
  | "judicatura"
  | "judicaturaMando";
export type PanelAccess = Record<PanelId, boolean>;

export type PanelCitizenSummary = {
  nuip: string;
  nombres: string;
  apellidos: string;
  robloxUsername: string;
  robloxAvatarUrl: string;
  multas: number;
};

export type PanelRecord = {
  id: string;
  entidad: string;
  tipo: string;
  descripcion: string;
  monto: number;
  estado: string;
  emisor: string;
  createdAt: string;
};
export type PanelLicense = { id: string; categoria: string; estado: string; createdAt: string };
export type LicenseApplicationEntry = {
  id: string;
  categoria: string;
  score: number;
  status: "PENDIENTE" | "APROBADA" | "RECHAZADA";
  rejectionReason: string | null;
  reviewedBy: string | null;
  reviewedAt: string | null;
  createdAt: string;
};
export type PanelVehicle = {
  id: string;
  placa: string;
  marca: string;
  modelo: string;
  color: string;
  estado: string;
  createdAt?: string;
  permisos?: VehiclePermit[];
};
export type VehiclePermit = {
  id: string;
  tipo: "SOAT" | "TECNOMECANICA";
  validUntil: string;
  createdAt: string;
};
export type PanelCase = {
  id: string;
  radicado: string;
  titulo: string;
  descripcion: string;
  estado: string;
  sentencia: string | null;
  emisor: string;
  createdAt: string;
  citizen?: { nuip: string; nombres: string; apellidos: string } | null;
};
export type SanctionEntry = {
  id: number;
  reason: string;
  nivel: number;
  duracion: number;
  revocada: boolean;
  mod: string;
  createdAt: string;
  expiresAt: string;
  status: "ACTIVA" | "VENCIDA" | "REVOCADA";
};
export type PanelProfile = PanelCitizenSummary & {
  fechaNacimiento: string;
  efectivo?: number;
  banco?: number;
  registros: PanelRecord[];
  licencias: PanelLicense[];
  vehiculos: PanelVehicle[];
  casos: PanelCase[];
  sanciones?: SanctionEntry[];
};
export type AuditEntry = {
  id: string;
  actor: string;
  accion: string;
  detalle: string;
  createdAt: string;
};