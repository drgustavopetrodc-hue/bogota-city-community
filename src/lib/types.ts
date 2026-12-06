export type Tab = "inicio" | "cedula" | "economia";

export type Message = { type: "success" | "error"; text: string };

export type Transaction = {
  id: string;
  tipo: string;
  monto: number;
  detalle: string;
  createdAt: string;
};

export type Citizen = {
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
  efectivo: number;
  banco: number;
  multas: number;
  transacciones: Transaction[];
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

export type ApiResponse = { citizen?: Citizen; error?: string };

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
>;
