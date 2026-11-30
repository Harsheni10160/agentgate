export const metadata = { title: "AgentGate", description: "Runtime firewall for AI agents" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui", margin: 0, background: "#0b0d12", color: "#e6e6e6" }}>
        {children}
      </body>
    </html>
  );
}
