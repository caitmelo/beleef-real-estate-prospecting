import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/NotFound";
import { Route, Switch } from "wouter";
import ErrorBoundary from "./components/ErrorBoundary";
import { ThemeProvider } from "./contexts/ThemeContext";
import Home from "./pages/Home";
import Today from "./pages/Today";
import { AllLeads, Candidates, Runs } from "./pages/Lists";
import Settings from "./pages/Settings";

function Router() {
  return (
    <Switch>
      <Route path={"/"} component={Today} />
      <Route path={"/leads"} component={AllLeads} />
      <Route path={"/candidates"} component={Candidates} />
      <Route path={"/runs"} component={Runs} />
      <Route path={"/settings"} component={Settings} />
      {/* Original homeowner neighbourhood prototype (historical snapshot) */}
      <Route path={"/neighbourhood"} component={Home} />
      <Route path={"/404"} component={NotFound} />
      <Route component={NotFound} />
    </Switch>
  );
}

function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider defaultTheme="light">
        <TooltipProvider>
          <Toaster position="bottom-center" />
          <Router />
        </TooltipProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

export default App;
