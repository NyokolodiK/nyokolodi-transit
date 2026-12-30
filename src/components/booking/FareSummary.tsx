import {
  MANUAL_CONFIRMATION_MESSAGE,
  PER_VEHICLE_RATES_NOTE,
  PRICING_CONFIG,
  type PricingMode,
  type QuoteLineItem,
} from "@/lib/pricing";

interface FareSummaryProps {
  display: string;
  explanation: string;
  tollsIncluded?: boolean;
  pricingMode?: PricingMode;
  lineItems?: QuoteLineItem[];
  needsManualConfirmation?: boolean;
  manualConfirmationMessage?: string | null;
  alternateVehicle?: { label: string; display: string } | null;
}

export default function FareSummary({
  display,
  explanation,
  tollsIncluded = false,
  pricingMode,
  lineItems = [],
  needsManualConfirmation = false,
  manualConfirmationMessage,
  alternateVehicle,
}: FareSummaryProps) {
  return (
    <div className="bg-[#FAFDFB] rounded-2xl p-3.5 border border-emerald-100 flex items-start justify-between gap-3">
      <div className="min-w-0 flex-1">
        <span className="text-[11px] font-semibold text-gray-500 uppercase">
          Estimated Fare
        </span>
        {needsManualConfirmation ? (
          <p
            role="alert"
            className="mt-0.5 text-sm font-bold leading-snug text-amber-900"
          >
            {manualConfirmationMessage || MANUAL_CONFIRMATION_MESSAGE}
          </p>
        ) : (
          <p className="text-xl font-black text-[#146C36]">{display}</p>
        )}
        {!needsManualConfirmation && (
          <span className="block text-[11px] text-gray-500">{explanation}</span>
        )}
        <span className="block text-[11px] text-gray-400">
          {tollsIncluded
            ? "Tolls included · Parking excluded"
            : "Tolls & parking excluded"}
        </span>
        <span className="mt-1 block text-[11px] text-gray-500">
          {PER_VEHICLE_RATES_NOTE}
        </span>

        {alternateVehicle && !needsManualConfirmation && (
          <p className="mt-2 inline-flex max-w-full items-center rounded-full border border-emerald-100 bg-white px-2.5 py-1 text-[11px] font-medium text-emerald-900">
            <span className="truncate">
              Lower fare for up to {PRICING_CONFIG.alternateDzireMaxPassengers}{" "}
              passengers &amp; {PRICING_CONFIG.alternateDzireMaxBags} bags:{" "}
              {alternateVehicle.label} {alternateVehicle.display}
            </span>
          </p>
        )}

        {lineItems.length > 0 && (
          <details className="mt-2 rounded-xl border border-emerald-100/80 bg-white/70 px-2.5 py-2">
            <summary className="cursor-pointer select-none list-none text-[11px] font-semibold text-[#146C36] underline-offset-2 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#146C36]">
              View fare breakdown
            </summary>
            <dl className="mt-2 space-y-1 text-[11px]">
              {pricingMode && (
                <div className="flex items-center justify-between gap-3 text-gray-500">
                  <dt>pricingMode</dt>
                  <dd className="font-medium text-gray-700">{pricingMode}</dd>
                </div>
              )}
              {lineItems.map((item) => (
                <div
                  key={item.key}
                  className={`flex items-center justify-between gap-3 ${
                    item.key === "total"
                      ? "border-t border-emerald-100 pt-1 font-bold text-gray-900"
                      : "text-gray-600"
                  }`}
                >
                  <dt>{item.label}</dt>
                  <dd>{item.display}</dd>
                </div>
              ))}
            </dl>
          </details>
        )}
      </div>
      <div className="shrink-0 text-right text-[11px] text-gray-500">
        <span className="block font-medium text-emerald-800">Estimate only</span>
        <span>Cash or Bank EFT</span>
      </div>
    </div>
  );
}
