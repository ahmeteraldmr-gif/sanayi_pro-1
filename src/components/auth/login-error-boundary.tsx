"use client";

import type { ReactNode } from "react";
import { catchError, type ErrorInfo } from "next/error";
import { LoginStaticFallback } from "./login-fallback";

interface Props {
  children: ReactNode;
  redirectTo?: string;
  demoEnabled?: boolean;
}

function LoginErrorFallback(
  { redirectTo, demoEnabled }: Props,
  { error }: ErrorInfo,
) {
  console.error("Login form error caught by boundary:", error);
  return (
    <LoginStaticFallback
      redirectTo={redirectTo}
      demoEnabled={demoEnabled}
      isFallback
    />
  );
}

export const LoginErrorBoundary = catchError(LoginErrorFallback);
