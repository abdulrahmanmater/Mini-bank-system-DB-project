import { AuthProvider } from "./app/providers/AuthProvider"
import AppRouter from "./app/router/router"

export default function App() {
  return (
    <AuthProvider>
      <AppRouter />
    </AuthProvider>
  )
}
