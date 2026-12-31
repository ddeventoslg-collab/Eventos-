import { BrowserRouter, Route, Routes } from "react-router-dom";
import { lazy, Suspense } from "react";
import { RegistrationPortal } from "./pages/RegistrationPortal";
import { LandingPage, NotFoundPage } from "./pages/PublicPages";
import { DashboardPage, WorkspacePage } from "./pages/WorkspacePages";
import { navigation } from "./navigation";
import { ThemeProvider } from "./ui/Theme";
import { Protected, RealAuthPage } from "./auth/Auth";
import { AccountFlows, LocalMailbox } from "./auth/AccountFlows";
import { OAuthCompletion, OAuthWaiting } from "./auth/OAuthCompletion";

const AppShell = lazy(async () => ({ default: (await import("./layout/AppShell")).AppShell }));
const Events = lazy(async () => ({ default: (await import("./pages/Events")).Events }));
const Forms = lazy(async () => ({ default: (await import("./pages/Forms")).Forms }));
const Participants = lazy(async () => ({ default: (await import("./pages/Participants")).Participants }));
const Reports = lazy(async () => ({ default: (await import("./pages/Reports")).Reports }));
const SecurityPage = lazy(async () => ({ default: (await import("./pages/SecurityPage")).SecurityPage }));
const OrganizationProvider = lazy(async () => ({ default: (await import("./organizations/context")).OrganizationProvider }));
const WorkspaceGuard = lazy(async () => ({ default: (await import("./organizations/context")).WorkspaceGuard }));
const OrganizationForm = lazy(async () => ({ default: (await import("./organizations/OrganizationPage")).OrganizationForm }));
const TeamRoute = lazy(async () => ({ default: (await import("./organizations/TeamPage")).TeamRoute }));
const AcceptInvitation = lazy(async () => ({ default: (await import("./organizations/TeamPage")).AcceptInvitation }));
const PlatformPage = lazy(async () => ({ default: (await import("./pages/PlatformPage")).PlatformPage }));
const Mail = lazy(() => import("./pages/Mail"));
const Certificates = lazy(() => import("./pages/Certificates"));
const CertificateCheck = lazy(() => import("./pages/CertificateCheck"));
const Attendance = lazy(() => import("./pages/Attendance"));
const Scanner = lazy(async () => ({
  default: (await import("./pages/Scanner")).Scanner,
}));
export function App() {
  return (
    <ThemeProvider>
      <BrowserRouter>
        <Suspense fallback={<p role="status">Cargando…</p>}>
        <Routes>
          <Route
            path="/baja"
            element={
              <Suspense>
                <Mail unsubscribe />
              </Suspense>
            }
          />
          <Route path="/inscripcion/:slug" element={<RegistrationPortal />} />
          <Route
            path="/verificar"
            element={
              <Suspense>
                <CertificateCheck />
              </Suspense>
            }
          />
          <Route path="/" element={<LandingPage />} />
          <Route
            path="/iniciar-sesion"
            element={<RealAuthPage key="login" mode="login" />}
          />
          <Route
            path="/registro"
            element={<RealAuthPage key="register" mode="register" />}
          />
          <Route
            path="/recuperar-contrasena"
            element={<AccountFlows mode="recover" />}
          />
          <Route
            path="/reenviar-verificacion"
            element={<AccountFlows mode="resend" />}
          />
          <Route
            path="/verificar-correo"
            element={<AccountFlows mode="verify" />}
          />
          <Route
            path="/restablecer-contrasena"
            element={<AccountFlows mode="reset" />}
          />
          <Route path="/buzon-local" element={<LocalMailbox />} />
          <Route path="/confirmar-registro" element={<OAuthWaiting />} />
          <Route path="/completar-registro" element={<OAuthCompletion />} />
          <Route element={<Protected />}>
            <Route
              element={
                <OrganizationProvider>
                  <AppShell />
                </OrganizationProvider>
              }
            >
              <Route element={<WorkspaceGuard />}>
                <Route path="/app" element={<DashboardPage welcome />} />
                <Route path="/app/reportes" element={<Reports />} />
                <Route path="/app/dashboard" element={<DashboardPage />} />
                {navigation
                  .flatMap((section) => section.items)
                  .filter(
                    (item) =>
                      ![
                        "/app",
                        "/app/dashboard",
                        "/app/reportes",
                        "/app/eventos",
                        "/app/formularios",
                        "/app/inscripciones",
                        "/app/participantes",
                        "/app/escaner",
                        "/app/asistencias",
                        "/app/correos",
                        "/app/correos/cuentas",
                        "/app/correos/plantillas",
                        "/app/correos/historial",
                        "/app/certificados/plantillas",
                        "/app/certificados/emitidos",
                        "/app/certificados/verificacion",
                        "/app/perfil",
                        "/app/organizaciones",
                        "/app/usuarios",
                      ].includes(item.path),
                  )
                  .map((item) => (
                    <Route
                      key={item.path}
                      path={item.path}
                      element={<WorkspacePage item={item} />}
                    />
                  ))}
                <Route
                  path="/app/correos/*"
                  element={
                    <Suspense>
                      <Mail />
                    </Suspense>
                  }
                />
                <Route path="/app/perfil" element={<SecurityPage />} />
                <Route path="/app/usuarios" element={<TeamRoute />} />
                <Route path="/app/plataforma" element={<PlatformPage />} />
                <Route
                  path="/app/invitaciones"
                  element={<AcceptInvitation />}
                />
                <Route
                  path="/app/organizaciones"
                  element={<OrganizationForm />}
                />
                <Route
                  path="/app/organizaciones/nueva"
                  element={<OrganizationForm create />}
                />
                <Route
                  path="/app/asistencias"
                  element={
                    <Suspense fallback={<p>Cargando asistencia…</p>}>
                      <Attendance />
                    </Suspense>
                  }
                />
                <Route path="/app/eventos" element={<Events />} />
                <Route path="/app/formularios" element={<Forms />} />
                <Route path="/app/inscripciones" element={<Participants />} />
                <Route path="/app/participantes" element={<Participants />} />
                <Route
                  path="/app/escaner"
                  element={
                    <Suspense fallback={<p>Cargando escáner…</p>}>
                      <Scanner />
                    </Suspense>
                  }
                />
                <Route path="/app/formularios/:formId" element={<Forms />} />
                <Route path="/app/eventos/nuevo" element={<Events create />} />
                <Route path="/app/eventos/:id" element={<Events />} />
                <Route
                  path="/app/eventos/:id/editar"
                  element={<Events edit />}
                />
                <Route
                  path="/app/certificados/editor"
                  element={
                    <Suspense>
                      <Certificates studio />
                    </Suspense>
                  }
                />
                <Route
                  path="/app/certificados/plantillas"
                  element={
                    <Suspense>
                      <Certificates studio />
                    </Suspense>
                  }
                />
                <Route
                  path="/app/certificados/emitidos"
                  element={
                    <Suspense>
                      <Certificates />
                    </Suspense>
                  }
                />
                <Route
                  path="/app/certificados/verificacion"
                  element={
                    <Suspense>
                      <CertificateCheck />
                    </Suspense>
                  }
                />
              </Route>
            </Route>
          </Route>
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
        </Suspense>
      </BrowserRouter>
    </ThemeProvider>
  );
}
