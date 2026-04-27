const formatDate = (dateInput) => {
  const d = new Date(dateInput);

  // Mendapatkan tahun, bulan, dan tanggal
  let tahun = d.getFullYear();
  // getMonth() dimulai dari 0, tambahkan 1. padStart memastikan 2 digit
  let bulan = String(d.getMonth() + 1).padStart(2, "0");
  let tanggal = String(d.getDate()).padStart(2, "0");

  return `${tanggal}/${bulan}/${tahun}`;
};

export default formatDate;