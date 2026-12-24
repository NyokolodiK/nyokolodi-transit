interface FareSummaryProps {
  display: string;
  explanation: string;
  tollsIncluded?: boolean;
}

export default function FareSummary({
  display,
  explanation,
  tollsIncluded = false,
}: FareSummaryProps) {
  return (
    <div className="bg-[#FAFDFB] rounded-2xl p-3.5 border border-emerald-100 flex items-center justify-between">
      <div>
        <span className="text-[11px] font-semibold text-gray-500 uppercase">
          Estimated Fare
        </span>
        <p className="text-xl font-black text-[#146C36]">{display}</p>
        <span className="block text-[11px] text-gray-500">{explanation}</span>
        <span className="block text-[11px] text-gray-400">
          {tollsIncluded
            ? "Tolls included · Parking excluded"
            : "Tolls & parking excluded"}
        </span>
      </div>
      <div className="text-right text-[11px] text-gray-500">
        <span className="block font-medium text-emerald-800">Estimate only</span>
        <span>Cash or Bank EFT</span>
      </div>
    </div>
  );
}
