import { useEffect, useRef, useState } from "react";
import { Button, TextField } from "@mui/material";
import { useTranslation } from "react-i18next";
import type { DonationInfo } from "../entities/DonationInfo";

// Sitenin /api/panel/ilan-cikar ucunun döndürdüğü taslak: alan adları DonationInfo ile aynı
export type IlanTaslagi = Pick<DonationInfo, "bloodGroup" | "bloodType" | "fullName" | "phone" | "date" | "hospital" | "location">;

// sunucuya gitmeden küçültülür: telefon ekran görüntüleri birkaç MB olabiliyor
async function kucult(dosya: Blob): Promise<string> {
  const bmp = await createImageBitmap(dosya);
  const oran = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * oran);
  c.height = Math.round(bmp.height * oran);
  c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.85);
}

/**
 * Gelen ilanın görselinden/metninden formu doldurur. Yalnızca yönetim paneline (kanakademi.com.tr/yonetim)
 * giriş yapmış editör/yöneticiye görünür; ziyaretçi için hiçbir şey çizilmez ve hiçbir veri gönderilmez.
 */
export default function IlanYukle({ onDoldur }: { onDoldur: (taslak: IlanTaslagi) => void }) {
  const { t } = useTranslation();
  const [csrf, setCsrf] = useState<string | null>(null);
  const [metin, setMetin] = useState("");
  const [gorsel, setGorsel] = useState<string | null>(null);
  const [bekliyor, setBekliyor] = useState(false);
  const [buyuk, setBuyuk] = useState(false);
  const [durum, setDurum] = useState<{ hata: boolean; mesaj: string } | null>(null);
  const dosyaRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    // asistan siteyle aynı kökende yayınlanır; oturum çerezi yoksa 401 döner ve kutu hiç görünmez
    fetch("/api/panel/ben")
      .then((y) => (y.ok ? y.json() : null))
      .then((ben) => {
        if (ben?.csrf && ben.rol !== "ogretmen" && !ben.sifreDegismeli) setCsrf(ben.csrf);
      })
      .catch(() => {});
  }, []);

  if (!csrf) return null;

  const gorselAl = async (dosya: Blob | undefined) => {
    if (!dosya?.type.startsWith("image/")) return false;
    try {
      setGorsel(await kucult(dosya));
      setDurum(null);
    } catch {
      setDurum({ hata: true, mesaj: t("ilanYukleGorselHata") });
    }
    return true;
  };

  const doldur = async () => {
    setBekliyor(true);
    setDurum(null);
    try {
      const y = await fetch("/api/panel/ilan-cikar", {
        method: "POST",
        headers: { "content-type": "application/json", "x-csrf": csrf },
        body: JSON.stringify({ metin, gorsel: gorsel ?? undefined }),
      });
      const veri = await y.json().catch(() => ({}));
      if (y.status === 401) return setDurum({ hata: true, mesaj: t("ilanYukleOturum") });
      if (!y.ok) return setDurum({ hata: true, mesaj: veri.hata ?? t("ilanYukleHata") });
      onDoldur(veri as IlanTaslagi);
      // ilan ekranda kalır: Elif Hanım formu ilanla karşılaştırıp doğrular (galeriye/mesaja dönmeden)
      setDurum({ hata: false, mesaj: t("ilanYukleTamam") });
    } catch {
      setDurum({ hata: true, mesaj: t("ilanYukleHata") });
    } finally {
      setBekliyor(false);
    }
  };

  return (
    <section
      className="ilan-yukle"
      aria-label={t("ilanYukleBaslik")}
      onPaste={(e) => {
        if (e.clipboardData.files[0]?.type.startsWith("image/")) {
          e.preventDefault();
          gorselAl(e.clipboardData.files[0]);
        }
      }}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        gorselAl(e.dataTransfer.files[0]);
      }}
    >
      <div className="ilan-yukle__ust">
        <span className="ilan-yukle__baslik">{t("ilanYukleBaslik")}</span>
        <a className="ilan-yukle__panel" href="/yonetim/">← {t("ilanYuklePanel")}</a>
      </div>
      <p className="ilan-yukle__aciklama">{t("ilanYukleAciklama")}</p>
      <TextField
        fullWidth
        multiline
        minRows={2}
        maxRows={6}
        size="small"
        margin="dense"
        label={t("ilanYukleMetin")}
        value={metin}
        onChange={(e) => setMetin(e.target.value)}
        slotProps={{ htmlInput: { maxLength: 5000 } }}
      />
      {gorsel && (
        // dokununca tam genişlikte açılır/kapanır (küçük yazılı ilanları okumak için)
        <button type="button" className="ilan-yukle__gorsel-dugme" aria-pressed={buyuk} onClick={() => setBuyuk(!buyuk)}>
          <img className={buyuk ? "ilan-yukle__gorsel ilan-yukle__gorsel--buyuk" : "ilan-yukle__gorsel"} src={gorsel} alt={t("ilanYukleBuyut")} />
        </button>
      )}
      <div className="ilan-yukle__dugmeler">
        <input
          ref={dosyaRef}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => {
            gorselAl(e.target.files?.[0]);
            e.target.value = ""; // aynı dosya yeniden seçilebilsin
          }}
        />
        <Button variant="outlined" size="small" onClick={() => (gorsel ? setGorsel(null) : dosyaRef.current?.click())}>
          {gorsel ? t("ilanYukleGorselKaldir") : t("ilanYukleGorselSec")}
        </Button>
        <Button variant="contained" size="small" disabled={bekliyor || (!metin.trim() && !gorsel)} onClick={doldur}>
          {bekliyor ? t("ilanYukleBekliyor") : t("ilanYukleDoldur")}
        </Button>
        {(metin || gorsel) && (
          <Button
            size="small"
            disabled={bekliyor}
            onClick={() => {
              setMetin("");
              setGorsel(null);
              setDurum(null);
            }}
          >
            {t("ilanYukleTemizle")}
          </Button>
        )}
      </div>
      {durum && (
        <p className={durum.hata ? "ilan-yukle__durum ilan-yukle__durum--hata" : "ilan-yukle__durum"} role="status">
          {durum.mesaj}
        </p>
      )}
    </section>
  );
}
