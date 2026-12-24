import {
  Award,
  BarChart3,
  CalendarDays,
  ClipboardCheck,
  FileCheck2,
  FileText,
  FormInput,
  History,
  Home,
  LayoutDashboard,
  Mail,
  MailCheck,
  QrCode,
  ScanLine,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Users,
  UsersRound,
  Building2,
  type LucideIcon,
} from "lucide-react";
export interface NavigationItem {
  label: string;
  path: string;
  description: string;
  icon?: LucideIcon;
}
export interface NavigationSection {
  label: string;
  items: NavigationItem[];
}
export const navigation: NavigationSection[] = [
  {
    label: "GENERAL",
    items: [
      {
        label: "Inicio",
        path: "/app",
        icon: Home,
        description: "Tu espacio de trabajo en EventFlow QR.",
      },
      {
        label: "Dashboard",
        path: "/app/dashboard",
        icon: LayoutDashboard,
        description: "Una vista general de tu actividad.",
      },
    ],
  },
  {
    label: "GESTIÓN DE EVENTOS",
    items: [
      {
        label: "Eventos",
        path: "/app/eventos",
        icon: CalendarDays,
        description:
          "Organiza y administra todos tus eventos en un solo lugar.",
      },
      {
        label: "Formularios",
        path: "/app/formularios",
        icon: FormInput,
        description: "Crea formularios que se adapten a cada evento.",
      },
      {
        label: "Inscripciones",
        path: "/app/inscripciones",
        icon: FileCheck2,
        description: "Consulta y gestiona las inscripciones a tus eventos.",
      },
      {
        label: "Participantes",
        path: "/app/participantes",
        icon: UsersRound,
        description: "Toda la información de tus participantes, organizada.",
      },
    ],
  },
  {
    label: "CONTROL DE ACCESO",
    items: [
      {
        label: "Acreditaciones",
        path: "/app/acreditaciones",
        icon: ShieldCheck,
        description: "Configura los puntos de acceso de tus eventos.",
      },
      {
        label: "Escáner QR",
        path: "/app/escaner",
        icon: ScanLine,
        description:
          "Verifica códigos de inscripciones sin registrar asistencia.",
      },
      {
        label: "Asistencias",
        path: "/app/asistencias",
        icon: ClipboardCheck,
        description: "Sigue la asistencia a cada actividad.",
      },
    ],
  },
  {
    label: "CERTIFICACIÓN",
    items: [
      {
        label: "Plantillas de certificados",
        path: "/app/certificados/plantillas",
        icon: Award,
        description: "Crea plantillas para reconocer cada participación.",
      },
      {
        label: "Certificados emitidos",
        path: "/app/certificados/emitidos",
        icon: FileCheck2,
        description: "Administra los certificados emitidos para tus eventos.",
      },
      {
        label: "Verificación de certificados",
        path: "/app/certificados/verificacion",
        icon: QrCode,
        description: "Consulta la autenticidad de un certificado.",
      },
    ],
  },
  {
    label: "COMUNICACIONES",
    items: [
      {
        label: "Correos electrónicos",
        path: "/app/correos",
        icon: Mail,
        description: "Mantén a tus participantes informados en cada etapa.",
      },
      {
        label: "Plantillas de correo",
        path: "/app/correos/plantillas",
        icon: FileText,
        description: "Prepara mensajes para tus comunicaciones.",
      },
      {
        label: "Cuentas conectadas",
        path: "/app/correos/cuentas",
        icon: MailCheck,
        description: "Gestiona las cuentas autorizadas para enviar correos.",
      },
      {
        label: "Historial de envíos",
        path: "/app/correos/historial",
        icon: History,
        description: "Consulta el estado de tus comunicaciones.",
      },
    ],
  },
  {
    label: "ADMINISTRACIÓN",
    items: [
      {
        label: "Reportes y estadísticas",
        path: "/app/reportes",
        icon: BarChart3,
        description: "Comprende el impacto de tus eventos.",
      },
      {
        label: "Organizaciones",
        path: "/app/organizaciones",
        icon: Building2,
        description: "Administra los espacios de trabajo de tu organización.",
      },
      {
        label: "Usuarios y permisos",
        path: "/app/usuarios",
        icon: Users,
        description: "Gestiona el acceso de tu equipo.",
      },
      {
        label: "Configuración",
        path: "/app/configuracion",
        icon: Settings,
        description: "Personaliza las preferencias de tu espacio de trabajo.",
      },
      {
        label: "Perfil",
        path: "/app/perfil",
        icon: SlidersHorizontal,
        description: "Administra tu información y preferencias personales.",
      },
    ],
  },
];
