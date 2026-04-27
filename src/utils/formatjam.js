const formatTimeHelper = (timeVal) => {
  if (!timeVal) return "";
  if (
    typeof timeVal === "string" &&
    timeVal.length <= 5 &&
    timeVal.includes(":")
  )
    return timeVal;
  try {
    const d = new Date(timeVal);
    if (!isNaN(d.getTime()))
      return d
        .toLocaleTimeString("id-ID", {
          hour: "2-digit",
          minute: "2-digit",
          hour12: false,
        })
        .replace(".", ":");
  } catch (e) {}
  return String(timeVal).substring(0, 5);
};

export default formatTimeHelper