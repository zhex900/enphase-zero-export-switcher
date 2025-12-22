#!/bin/bash

# Setup SSM Parameters for Amber Watchdog
# Usage: ./scripts/setup-ssm-parameters.sh

set -e

REGION=${AWS_REGION:-ap-southeast-2}
PREFIX="/amber-watchdog"

echo "Setting up SSM Parameters in region: $REGION"
echo "Parameter prefix: $PREFIX"
echo ""

# Function to create/update SSM parameter
put_parameter() {
    local name=$1
    local value=$2
    local description=$3
    local param_type=${4:-String}
    
    echo "Setting parameter: $name"
    aws ssm put-parameter \
        --name "$name" \
        --value "$value" \
        --description "$description" \
        --type "$param_type" \
        --overwrite \
        --region "$REGION" \
        > /dev/null
}

# Cognito Configuration
echo "=== Cognito Configuration ==="
read -p "Cognito User Pool ID: " COGNITO_USER_POOL_ID
read -p "Cognito App Client ID: " COGNITO_APP_CLIENT_ID
read -p "Cognito Username (email): " COGNITO_USERNAME

put_parameter "$PREFIX/cognito/user-pool-id" "$COGNITO_USER_POOL_ID" "Cognito User Pool ID for Amber authentication"
put_parameter "$PREFIX/cognito/app-client-id" "$COGNITO_APP_CLIENT_ID" "Cognito App Client ID for Amber authentication"
put_parameter "$PREFIX/cognito/username" "$COGNITO_USERNAME" "Cognito username (email) for Amber authentication"

# Amber Configuration
echo ""
echo "=== Amber Configuration ==="
read -p "Amber Site ID: " AMBER_SITE_ID
read -p "Amber Config ID: " AMBER_CONFIG_ID

put_parameter "$PREFIX/amber/site-id" "$AMBER_SITE_ID" "Amber site ID"
put_parameter "$PREFIX/amber/config-id" "$AMBER_CONFIG_ID" "Amber configuration ID"

# Notification Configuration
echo ""
echo "=== Notification Configuration ==="
read -p "Notification Email: " NOTIFICATION_EMAIL

put_parameter "$PREFIX/notification-email" "$NOTIFICATION_EMAIL" "Email address for notifications"

# Location Configuration
echo ""
echo "=== Location Configuration ==="
read -p "Latitude (default: -33.0): " LOCATION_LAT
read -p "Longitude (default: 151.0): " LOCATION_LON

LOCATION_LAT=${LOCATION_LAT:--33.0}
LOCATION_LON=${LOCATION_LON:-151.0}

put_parameter "$PREFIX/location/lat" "$LOCATION_LAT" "Location latitude for weather forecasts"
put_parameter "$PREFIX/location/lon" "$LOCATION_LON" "Location longitude for weather forecasts"

# Enphase Configuration (optional)
echo ""
echo "=== Enphase Configuration (Optional) ==="
read -p "Enphase System ID (press enter to skip): " ENPHASE_SYSTEM_ID

if [ ! -z "$ENPHASE_SYSTEM_ID" ]; then
    put_parameter "$PREFIX/enphase/system-id" "$ENPHASE_SYSTEM_ID" "Enphase system ID for zero-export control"
fi

# Watchdog Configuration
echo ""
echo "=== Watchdog Configuration ==="
read -p "Override Duration (minutes, default: 30): " OVERRIDE_DURATION
read -p "Min Charge Price (cents/kWh, default: 1): " MIN_CHARGE_PRICE
read -p "Max Sell Price (cents/kWh, default: 50): " MAX_SELL_PRICE
read -p "Max Battery Sell Percentage (default: 30): " MAX_BATTERY_SELL

OVERRIDE_DURATION=${OVERRIDE_DURATION:-30}
MIN_CHARGE_PRICE=${MIN_CHARGE_PRICE:-1}
MAX_SELL_PRICE=${MAX_SELL_PRICE:-50}
MAX_BATTERY_SELL=${MAX_BATTERY_SELL:-30}

put_parameter "$PREFIX/watchdog/override-duration-minutes" "$OVERRIDE_DURATION" "Duration of battery overrides in minutes"
put_parameter "$PREFIX/watchdog/min-charge-price-cents" "$MIN_CHARGE_PRICE" "Minimum price to charge from grid (cents/kWh)"
put_parameter "$PREFIX/watchdog/max-sell-price-cents" "$MAX_SELL_PRICE" "Minimum price to sell to grid (cents/kWh)"
put_parameter "$PREFIX/watchdog/max-battery-sell-percentage" "$MAX_BATTERY_SELL" "Maximum battery % to deplete when selling"
put_parameter "$PREFIX/watchdog/check-interval-minutes" "1" "Watchdog check interval in minutes"

# Feature Flags
echo ""
echo "=== Feature Flags ==="
read -p "Enable Email Notifications? (true/false, default: true): " ENABLE_EMAIL
read -p "Enable Enphase Control? (true/false, default: false): " ENABLE_ENPHASE
read -p "Enable Weather Forecast? (true/false, default: true): " ENABLE_WEATHER
read -p "Dry Run Mode? (true/false, default: false): " DRY_RUN

ENABLE_EMAIL=${ENABLE_EMAIL:-true}
ENABLE_ENPHASE=${ENABLE_ENPHASE:-false}
ENABLE_WEATHER=${ENABLE_WEATHER:-true}
DRY_RUN=${DRY_RUN:-false}

put_parameter "$PREFIX/features/enable-email-notifications" "$ENABLE_EMAIL" "Enable email notifications"
put_parameter "$PREFIX/features/enable-enphase-control" "$ENABLE_ENPHASE" "Enable Enphase zero-export control"
put_parameter "$PREFIX/features/enable-weather-forecast" "$ENABLE_WEATHER" "Enable weather forecast integration"
put_parameter "$PREFIX/features/dry-run" "$DRY_RUN" "Dry run mode (no actual changes)"

echo ""
echo "✅ All SSM parameters configured successfully!"
echo ""
echo "Next steps:"
echo "1. Create secrets in AWS Secrets Manager:"
echo "   - Secret name: amber-watchdog-secrets"
echo "   - Secret value (JSON):"
echo "     {"
echo "       \"COGNITO_PASSWORD\": \"your-cognito-password\","
echo "       \"RESEND_API_KEY\": \"your-resend-api-key\","
echo "       \"WEATHER_API_KEY\": \"your-weather-api-key\","
echo "       \"ENPHASE_API_KEY\": \"your-enphase-api-key\""
echo "     }"
echo ""
echo "2. Deploy with Pulumi: cd infrastructure && pulumi up"
