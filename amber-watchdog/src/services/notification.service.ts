import { Resend } from 'resend';
import { Config } from '../config/index.js';
import { WatchdogDecision, SmartShiftStatus } from '../types/index.js';

export function createNotificationService(config: Config) {
  const resend = new Resend(config.resend.apiKey);

  function buildSubject(decision: WatchdogDecision): string {
    if (decision.actionTaken === 'none') {
      return '✅ Amber Watchdog: All Systems Normal';
    }
    return `⚠️ Amber Watchdog: ${decision.badStates.length} Issue(s) Detected`;
  }

  function buildEmailBody(decision: WatchdogDecision, status: SmartShiftStatus): string {
    return `
      <!DOCTYPE html>
      <html>
        <head>
          <style>
            body { font-family: Arial, sans-serif; line-height: 1.6; }
            .container { max-width: 600px; margin: 0 auto; padding: 20px; }
            .alert { background: #fef2f2; border-left: 4px solid #dc2626; padding: 15px; margin: 10px 0; }
            .info { background: #eff6ff; border-left: 4px solid #2563eb; padding: 15px; margin: 10px 0; }
            .success { background: #f0fdf4; border-left: 4px solid #16a34a; padding: 15px; margin: 10px 0; }
            table { width: 100%; border-collapse: collapse; margin: 15px 0; }
            th, td { padding: 10px; text-align: left; border-bottom: 1px solid #e5e7eb; }
            th { background: #f3f4f6; }
          </style>
        </head>
        <body>
          <div class="container">
            <h1>Amber Watchdog Alert</h1>
            <p><strong>Time:</strong> ${new Date(decision.timestamp).toLocaleString()}</p>
            <p><strong>Action:</strong> ${decision.actionTaken}</p>

            ${decision.badStates.length > 0 ? `
              <div class="alert">
                <h2>⚠️ Issues Detected:</h2>
                <ul>
                  ${decision.badStates.map((bs) => `<li><strong>${bs.type}</strong>: ${bs.description}</li>`).join('')}
                </ul>
              </div>
            ` : ''}

            <div class="info">
              <h2>Current Status</h2>
              <table>
                <tr><th>Metric</th><th>Value</th></tr>
                <tr><td>Battery SoC</td><td>${status.live.stateOfChargePercentage}%</td></tr>
                <tr><td>Solar Power</td><td>${status.live.solarPowerW}W</td></tr>
                <tr><td>Battery Power</td><td>${status.live.batteryPowerW}W</td></tr>
                <tr><td>Import Price</td><td>${status.live.currentGeneralUsagePrice}¢/kWh</td></tr>
                <tr><td>Export Price</td><td>${status.live.currentFeedInPrice}¢/kWh</td></tr>
              </table>
            </div>

            ${decision.newOverride ? `
              <div class="info">
                <h2>Override Applied</h2>
                <p><strong>Action:</strong> ${decision.newOverride.value}</p>
                <p><strong>Duration:</strong> ${decision.newOverride.durationMinutes} minutes</p>
                <p><strong>Reason:</strong> ${decision.reason}</p>
              </div>
            ` : ''}
          </div>
        </body>
      </html>
    `;
  }

  async function sendAlert(decision: WatchdogDecision, status: SmartShiftStatus): Promise<void> {
    if (!config.features.enableEmailNotifications) {
      console.log('[DRY RUN] Would send email notification');
      return;
    }

    const subject = buildSubject(decision);
    const html = buildEmailBody(decision, status);

    await resend.emails.send({
      from: 'Amber Watchdog <onboarding@resend.dev>',
      to: config.resend.notificationEmail,
      subject,
      html,
    });
  }

  async function sendDailySummary(decisions: WatchdogDecision[], status: SmartShiftStatus): Promise<void> {
    if (!config.features.enableEmailNotifications) {
      console.log('[DRY RUN] Would send daily summary');
      return;
    }

    const interventions = decisions.filter((d) => d.actionTaken !== 'none');
    const badStateCount = decisions.reduce((sum, d) => sum + d.badStates.length, 0);

    const html = `
      <!DOCTYPE html>
      <html>
        <head>
          <style>
            body { font-family: Arial, sans-serif; line-height: 1.6; }
            .container { max-width: 600px; margin: 0 auto; padding: 20px; }
            .header { background: #1e40af; color: white; padding: 20px; border-radius: 5px; }
            .stats { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin: 20px 0; }
            .stat-box { background: #f3f4f6; padding: 15px; border-radius: 5px; }
            .stat-value { font-size: 24px; font-weight: bold; color: #1e40af; }
            .stat-label { color: #6b7280; font-size: 14px; }
            .intervention { background: #fef3c7; padding: 10px; margin: 10px 0; border-left: 4px solid #f59e0b; }
          </style>
        </head>
        <body>
          <div class="container">
            <div class="header">
              <h1>Amber Watchdog Daily Summary</h1>
              <p>${new Date().toLocaleDateString()}</p>
            </div>
            
            <div class="stats">
              <div class="stat-box">
                <div class="stat-value">${interventions.length}</div>
                <div class="stat-label">Interventions</div>
              </div>
              <div class="stat-box">
                <div class="stat-value">${badStateCount}</div>
                <div class="stat-label">Bad States Detected</div>
              </div>
              <div class="stat-box">
                <div class="stat-value">${status.live.stateOfChargePercentage}%</div>
                <div class="stat-label">Current Battery</div>
              </div>
              <div class="stat-box">
                <div class="stat-value">${status.live.currentGeneralUsagePrice}¢</div>
                <div class="stat-label">Current Price</div>
              </div>
            </div>

            ${interventions.length > 0 ? `
              <h2>Recent Interventions</h2>
              ${interventions.slice(-5).map((d) => `
                <div class="intervention">
                  <strong>${new Date(d.timestamp).toLocaleTimeString()}</strong>: ${d.reason}
                </div>
              `).join('')}
            ` : '<p>No interventions needed today - Smart Shift is working well!</p>'}
          </div>
        </body>
      </html>
    `;

    await resend.emails.send({
      from: 'Amber Watchdog <onboarding@resend.dev>',
      to: config.resend.notificationEmail,
      subject: `Amber Watchdog Daily Summary - ${interventions.length} interventions`,
      html,
    });
  }

  return {
    sendAlert,
    sendDailySummary,
  };
}

export type NotificationService = ReturnType<typeof createNotificationService>;
