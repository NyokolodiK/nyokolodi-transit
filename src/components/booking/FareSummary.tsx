import {
  MANUAL_CONFIRMATION_MESSAGE,
  PRICING_CONFIG,
} from "@/lib/pricing";

interface FareSummaryProps {
  display: string;
  explanation: string;
  tollsIncluded?: boolean;
  needsManualConfirmation?: boolean;
  manualConfirmationMessage?: string | null;
  alternateVehicle?: { label: string; display: string } | null;
}

export default function FareSummary({
  display,
  explanation,
  tollsIncluded = false,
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
        {alternateVehicle && !needsManualConfirmation && (
          <p className="mt-2 inline-flex max-w-full items-center rounded-full border border-emerald-100 bg-white px-2.5 py-1 text-[11px] font-medium text-emerald-900">
            <span className="truncate">
              Lower fare for up to {PRICING_CONFIG.alternateDzireMaxPassengers}{" "}
              passengers &amp; {PRICING_CONFIG.alternateDzireMaxBags} bags:{" "}
              {alternateVehicle.label} {alternateVehicle.display}
            </span>
          </p>
        )}

      </div>
      <div className="shrink-0 text-right text-[11px] text-gray-500">
        <span className="block font-medium text-emerald-800">Estimate only</span>
        <span>Cash or Bank EFT</span>
      </div>
    </div>
  );
}
