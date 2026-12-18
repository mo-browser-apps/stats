import { startCrashReports } from "./crash-reports";
import { Application } from "./application";

startCrashReports();
new Application().initialize();
