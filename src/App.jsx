import React, { useEffect, useMemo, useState, useRef } from "react";
import { doc, onSnapshot, setDoc } from "firebase/firestore";
import { db } from "./firebase";

const colors = {
  racks: ["#a8c8ff", "#6fa8ff", "#3d6bd9", "#4fa3b2"], // R1–R4
  sections: ["#c8f7c5", "#8de48a", "#4caf50", "#d4ffb2", "#2e7d32", "#b2ffd9"], // S1 / S2
  connex: ["#ffd8a8", "#ffb066", "#cc6e1a"], // C1–C3
};

// Section definitions with group placement on the map
const sections = [
  // Right lower rack (near front doors on right side)
  { id: "R1-Low", color: colors.racks[0], group: "right-lower" },
  { id: "R1-Mid", color: colors.racks[0], group: "right-lower" },
  { id: "R1-Top", color: colors.racks[0], group: "right-lower" },

  // Right upper rack (above R1)
  { id: "R2-Low", color: colors.racks[1], group: "right-upper" },
  { id: "R2-Mid", color: colors.racks[1], group: "right-upper" },
  { id: "R2-Top", color: colors.racks[1], group: "right-upper" },

  // Back wall rack at top of layout
  { id: "R3-Low", color: colors.racks[2], group: "back-rack" },
  { id: "R3-Mid", color: colors.racks[2], group: "back-rack" },
  { id: "R3-Top", color: colors.racks[2], group: "back-rack" },

  // Left wall stacks (not a rack – displayed as S3)
  { id: "R4-Inner", color: colors.racks[3], group: "left-wall" },
  { id: "R4-Outer", color: colors.racks[3], group: "left-wall" },

  // Interior islands – front row (closest to front doors): S1
  { id: "S1L", color: colors.sections[0], group: "islands-front" },
  { id: "S1M", color: colors.sections[1], group: "islands-front" },
  { id: "S1R", color: colors.sections[2], group: "islands-front" },

  // Interior islands – back row (closer to back wall): S2
  { id: "S2L", color: colors.sections[3], group: "islands-back" },
  { id: "S2M", color: colors.sections[4], group: "islands-back" },
  { id: "S2R", color: colors.sections[5], group: "islands-back" },

  // Connexes – outside
  { id: "C1", color: colors.connex[0], group: "connex-row" },
  { id: "C2", color: colors.connex[1], group: "connex-row" },
  { id: "C3", color: colors.connex[2], group: "connex-row" },
  { id: "C4", color: colors.connex[0], group: "connex-row" },
  { id: "C5", color: colors.connex[0], group: "connex-row" },
];
const connexIds = ["C1", "C2", "C3", "C4", "C5"];

// Base layout per section: rows × columns × stack height
const baseLayouts = {
  "R1-Low": { rows: 1, cols: 5, stack: 4 },
  "R1-Mid": { rows: 2, cols: 9, stack: 1 }, // 18 total
  "R1-Top": { rows: 2, cols: 11, stack: 1 }, // 22 total

  "R2-Low": { rows: 1, cols: 15, stack: 4 },
  "R2-Mid": { rows: 2, cols: 25, stack: 1 }, // visualized as 4 columns
  "R2-Top": { rows: 2, cols: 27, stack: 1 }, // visualized as 4 columns

  "R3-Low": { rows: 5, cols: 2, stack: 4 },
  "R3-Mid": { rows: 2, cols: 16, stack: 1 }, // visualized as 4 columns
  "R3-Top": { rows: 5, cols: 2, stack: 1 }, // 2×5 to fit box

  "R4-Inner": { rows: 1, cols: 25, stack: 8 },
  "R4-Outer": { rows: 1, cols: 27, stack: 8 },

  // S1 islands – visualized as 2 columns (1 prefix in col 1, 2 prefix in col 2)
  S1L: { rows: 2, cols: 12, stack: 8 },
  S1M: { rows: 2, cols: 11, stack: 8 },
  S1R: { rows: 2, cols: 12, stack: 8 },

  // S2 islands – visualized as 4 columns (prefix 1 in first 2, prefix 2 in last 2)
  S2L: { rows: 2, cols: 17, stack: 8 },
  S2M: { rows: 2, cols: 17, stack: 8 },
  S2R: { rows: 2, cols: 16, stack: 8 },

  // Connexes – visualized like S2 (4 columns)
  C1: { rows: 2, cols: 20, stack: 8 },
  C2: { rows: 2, cols: 19, stack: 8 },
  C3: { rows: 2, cols: 16, stack: 8 },
  C4: { rows: 2, cols: 20, stack: 8 },
  C5: { rows: 2, cols: 20, stack: 8 },
};
// --- Simple camera overlay for future scanning ---
function CameraScanner({ onResult, onClose }) {
  const videoRef = useRef(null);

  useEffect(() => {
  let stream;

  async function startCamera() {
    try {
      // 🔐 Browsers require HTTPS or localhost for camera access
      const isSecure =
        window.isSecureContext ||
        window.location.protocol === "https:" ||
        window.location.hostname === "localhost";

      if (!isSecure) {
        alert(
          "Camera access is blocked because this page is not using HTTPS.\n\n" +
            "On your phone you're opening the dev server over http://192.168... . " +
            "The camera will work once the app is served over HTTPS (for example with Firebase Hosting) " +
            "or if you run it directly on the device as localhost."
        );
        onClose();
        return;
      }

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        alert("This browser does not support camera access.");
        onClose();
        return;
      }

      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" }, // back camera on phones
      });

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
    } catch (err) {
      console.error("Error opening camera", err);
      alert("Could not access camera. Check browser permissions.");
      onClose();
    }
  }

  startCamera();

  return () => {
    if (stream) {
      stream.getTracks().forEach((t) => t.stop());
    }
  };
}, [onClose]);


  return (
    <div className="scanner-overlay">
      <div className="scanner-box">
        <video ref={videoRef} className="scanner-video" playsInline muted />
        {/* This button is just a placeholder – later we'll trigger onResult
            once we know how to decode the label. */}
        <button
          type="button"
          className="assign-btn"
          onClick={onClose}
        >
          Close camera
        </button>
      </div>
    </div>
  );
}

async function pushToFirestore(updatedState) {
  const ref = doc(db, "tire-shops", "shop1");

  try {
    await setDoc(ref, updatedState, { merge: true });
  } catch (err) {
    console.error("Error pushing to Firestore:", err);
  }
}

function App() {
  const emptyStackForm = {
    memberName: "",
    membershipNumber: "",
    tireSize: "",
    tireBrand: "",
    tireType: "",
    dotPrefix: "",
    dotSingle: "",
    dotSet: ["", "", "", ""],
    notes: "",              // NEW
  };


  const [searchTerm, setSearchTerm] = useState("");
    const [searchMode, setSearchMode] = useState("member"); // "member" | "live"
  const [isSearchModeMenuOpen, setIsSearchModeMenuOpen] = useState(false);

  const [liveSearchSize, setLiveSearchSize] = useState("");
  const [liveSearchBrand, setLiveSearchBrand] = useState("");
  const [liveSearchType, setLiveSearchType] = useState("");

  const [searchMessage, setSearchMessage] = useState("");   // NEW
  const [selectedSectionId, setSelectedSectionId] = useState(null);
  const [selectedStackKey, setSelectedStackKey] = useState(null);
  const [selectedSubStack, setSelectedSubStack] = useState("bottom");

  const [stackDetails, setStackDetails] = useState({});
  const [membershipMap, setMembershipMap] = useState({});
  const [customLayouts, setCustomLayouts] = useState({});
  const [editLayoutsMode, setEditLayoutsMode] = useState(false);

  const [form, setForm] = useState(emptyStackForm);
  const [clipboard, setClipboard] = useState(null);

  const [searchMatches, setSearchMatches] = useState([]); 
  const [searchCycleIndex, setSearchCycleIndex] = useState(0);
  const [lastSearchQuery, setLastSearchQuery] = useState("");

  const [layoutForm, setLayoutForm] = useState({
    rows: "",
    cols: "",
    stack: "",
  });

  const [connexCount, setConnexCount] = useState(3);
  const [connexLabels, setConnexLabels] = useState({});

  const [isHelpOpen, setIsHelpOpen] = useState(false);
const [hasLoadedFromStorage, setHasLoadedFromStorage] = useState(false);
const autoSaveTimeoutRef = useRef(null);
const lastSentStateRef = useRef(null);

const [isEditMode, setIsEditMode] = useState(true);   // NEW
const [isScanOpen, setIsScanOpen] = useState(false);  // camera overlay open?
const [lastChangeAt, setLastChangeAt] = useState(null); // NEW
const [hasLoadedFromFirestore, setHasLoadedFromFirestore] = useState(false);
// Keep track of the last data we pushed so we don't spam Firestore
const lastPushedRef = useRef(null);


  const fileInputRef = useRef(null);   // NEW – for import
   function handleExportAll() {
    const payload = {
  version: 1,
  stackDetails,
  membershipMap,
  customLayouts,
  connexCount,
  connexLabels,
};

    const json = JSON.stringify(payload, null, 2);
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);

    const a = document.createElement("a");
    a.href = url;
    const ts = new Date()
      .toISOString()
      .replace(/[-:]/g, "")
      .replace(/\..+/, "");
    a.download = `tire-layout-backup-${ts}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }
function toggleStackMode() {
  if (!selectedStackKey) return;

  const hasSubs = selectedStackKey.endsWith("::top") || selectedStackKey.endsWith("::bottom");

  let effKey = selectedStackKey;
  if (!hasSubs) {
    // single stack
    const current = stackDetails[effKey]?.mode === "live" ? "live" : "member";
    const newMode = current === "live" ? "member" : "live";
    updateStackMode(newMode);
  } else {
    // sub-stack (stack of 8)
    const current = stackDetails[effKey]?.mode === "live" ? "live" : "member";
    const newMode = current === "live" ? "member" : "live";
    updateStackMode(newMode);
  }
}

  function handleImportAll(event) {
    const file = event.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = JSON.parse(e.target.result);
        if (data.stackDetails && typeof data.stackDetails === "object") {
          setStackDetails(data.stackDetails);
        }
        if (data.membershipMap && typeof data.membershipMap === "object") {
          setMembershipMap(normalizeMembershipMap(data.membershipMap));
        }
        if (data.customLayouts && typeof data.customLayouts === "object") {
          setCustomLayouts(data.customLayouts);
        }
        if (typeof data.connexCount === "number") {
          setConnexCount(data.connexCount);
        }
        if (data.connexLabels && typeof data.connexLabels === "object") {
  setConnexLabels(data.connexLabels);
}

        setSearchMessage("Data imported successfully.");
      } catch (err) {
        console.error(err);
        setSearchMessage("Error importing file – not valid JSON.");
      } finally {
        event.target.value = "";
      }
    };
    reader.readAsText(file);
  }

  // Does a stack actually contain anything meaningful?
  function stackHasData(details) {
    if (!details) return false;
    if (
      details.memberName ||
      details.membershipNumber ||
      details.tireSize ||
      details.tireBrand ||
      details.tireType ||
      details.dotPrefix ||
      details.dotSingle ||
      (Array.isArray(details.dotSet) && details.dotSet.some(Boolean)) ||
      details.notes
    ) {
      return true;
    }
    return false;
  }

  // How many tires does ONE effective key hold (one base stack or one half of an 8-stack)?
  function getTiresPerEffectiveKey(sectionId) {
    const layout = getLayout(sectionId);
    if (!layout) return 0;
    if (layout.stack === 8 && hasSubStacks(sectionId)) {
      return layout.stack / 2; // 8 split into 4/4
    }
    return layout.stack || 1;
  }

  // For occupancy bar: in-use vs empty tires in a section
  function getSectionOccupancy(sectionId) {
    const capacity = getLayoutCapacity(sectionId);
    let inUse = 0;

    for (const [effKey, details] of Object.entries(stackDetails)) {
      if (!effKey.startsWith(sectionId + "::")) continue;
      if (!stackHasData(details)) continue;
      inUse += getTiresPerEffectiveKey(sectionId);
    }

    if (inUse > capacity) inUse = capacity;
    const empty = Math.max(0, capacity - inUse);
    return { inUse, empty };
  }

  // Which label to show for a section ID (R4-* displayed as S3-*)
  function getSectionDisplayId(sectionId) {
    if (sectionId === "R4-Inner") return "S3-Inner";
    if (sectionId === "R4-Outer") return "S3-Outer";
    return sectionId;
  }

 function normalizeMembershipMap(parsed) {
  if (!parsed || typeof parsed !== "object") return {};
  const result = {};

  Object.entries(parsed).forEach(([rawKey, value]) => {
    const normKey = normalizeTextKey(rawKey);
    if (!normKey) return;

    const arr = Array.isArray(value) ? value : [value];
    if (!result[normKey]) result[normKey] = [];

    arr.forEach((effKey) => {
      if (effKey && !result[normKey].includes(effKey)) {
        result[normKey].push(effKey);
      }
    });
  });

  return result;
}



  function updateMembershipIndex(oldDetails, newDetails, effectiveKey, map) {
    const newMap = { ...map };

        const removeKey = (entryKey) => {
      const k = normalizeTextKey(entryKey);
      if (!k) return;
      const arr = newMap[k];
      if (!arr) return;
      const filtered = arr.filter((x) => x !== effectiveKey);
      if (filtered.length) newMap[k] = filtered;
      else delete newMap[k];
    };

    const addKey = (entryKey) => {
      const k = normalizeTextKey(entryKey);
      if (!k) return;
      const arr = newMap[k] || [];
      if (!arr.includes(effectiveKey)) arr.push(effectiveKey);
      newMap[k] = arr;
    };


    if (oldDetails && oldDetails.mode === "member") {
      removeKey(oldDetails.memberName);
      removeKey(oldDetails.membershipNumber);
    }

    if (newDetails && newDetails.mode === "member") {
      addKey(newDetails.memberName);
      addKey(newDetails.membershipNumber);
    }

    return newMap;
  }

 // Load from localStorage
useEffect(() => {
  try {
    const storedStacks = localStorage.getItem("tireShopStackDetails");
    const storedMembers = localStorage.getItem("tireShopMembershipMap");
    const storedLayouts = localStorage.getItem("tireShopCustomLayouts");
    const storedConnex = localStorage.getItem("tireShopConnexCount");
    const storedConnexLabels = localStorage.getItem("tireShopConnexLabels");

    if (storedStacks) {
      const parsed = JSON.parse(storedStacks);
      if (parsed && typeof parsed === "object") {
        setStackDetails(parsed);
      }
    }

    if (storedMembers) {
      const parsed = JSON.parse(storedMembers);
      setMembershipMap(normalizeMembershipMap(parsed));
    }

    if (storedLayouts) {
      const parsed = JSON.parse(storedLayouts);
      if (parsed && typeof parsed === "object") {
        setCustomLayouts(parsed);
      }
    }

    if (storedConnex) {
      const parsed = parseInt(storedConnex, 10);
      if (!Number.isNaN(parsed)) {
        setConnexCount(parsed);
      }
    }

    // ✅ ADD THIS BACK IN HERE:
    if (storedConnexLabels) {
      const parsed = JSON.parse(storedConnexLabels);
      if (parsed && typeof parsed === "object") {
        setConnexLabels(parsed);
      }
    }
  } catch (err) {
    console.error("Error loading from localStorage", err);
  } finally {
    setHasLoadedFromStorage(true);
  }
}, []);
// 🔁 Whenever the main data changes, push to Firestore (after local load)
useEffect(() => {
  if (!hasLoadedFromStorage) return; // wait until localStorage has loaded

  const currentState = {
    stackDetails,
    membershipMap,
    customLayouts,
    connexCount,
    connexLabels,
  };

  const serialized = JSON.stringify(currentState);

  // If this is the same as the last thing we sent (e.g. from Firestore),
  // then don't write again – prevents infinite loops.
  if (lastSentStateRef.current === serialized) {
    return;
  }

  lastSentStateRef.current = serialized;

  // Optional: log so we can see it in the console
  console.log("Pushing to Firestore…", currentState);

  pushToFirestore(currentState);
}, [
  stackDetails,
  membershipMap,
  customLayouts,
  connexCount,
  connexLabels,
  hasLoadedFromStorage,
]);

// 🔥 Real-time Firestore → Local state sync
useEffect(() => {
  const ref = doc(db, "tire-shops", "shop1");

  const unsubscribe = onSnapshot(ref, (snap) => {
    if (!snap.exists()) return;
    const data = snap.data();

    // Update local state based on Firestore
    setStackDetails(data.stackDetails || {});
    setMembershipMap(data.membershipMap || {});
    setCustomLayouts(data.customLayouts || {});
    setConnexCount(data.connexCount ?? 3);
    setConnexLabels(data.connexLabels || {});
  });

  return () => unsubscribe();
}, []);


  useEffect(() => {
  if (!hasLoadedFromStorage) return;   // ⬅ skip first render
  localStorage.setItem("tireShopStackDetails", JSON.stringify(stackDetails));
}, [stackDetails, hasLoadedFromStorage]);
useEffect(() => {
  if (!hasLoadedFromStorage) return;
  localStorage.setItem(
    "tireShopConnexLabels",
    JSON.stringify(connexLabels)
  );
}, [connexLabels, hasLoadedFromStorage]);

useEffect(() => {
  if (!hasLoadedFromStorage) return;
  localStorage.setItem(
    "tireShopMembershipMap",
    JSON.stringify(membershipMap)
  );
}, [membershipMap, hasLoadedFromStorage]);

useEffect(() => {
  if (!hasLoadedFromStorage) return;
  localStorage.setItem(
    "tireShopCustomLayouts",
    JSON.stringify(customLayouts)
  );
}, [customLayouts, hasLoadedFromStorage]);

useEffect(() => {
  if (!hasLoadedFromStorage) return;
  localStorage.setItem("tireShopConnexCount", String(connexCount));
}, [connexCount, hasLoadedFromStorage]);
useEffect(() => {
  if (!hasLoadedFromStorage) return;
  setLastChangeAt(new Date().toISOString());
}, [stackDetails, membershipMap, customLayouts, connexCount, connexLabels]);
useEffect(() => {
  if (!hasLoadedFromStorage) return;

  // Don’t mark a “change” just for the initial empty load
  const hasAnyData =
    Object.keys(stackDetails).length ||
    Object.keys(membershipMap).length ||
    Object.keys(customLayouts).length ||
    connexCount !== 3 ||
    Object.keys(connexLabels).length;

  if (!hasAnyData) return;

  setLastChangeAt(new Date().toISOString());
}, [stackDetails, membershipMap, customLayouts, connexCount, connexLabels, hasLoadedFromStorage]);


  function getLayout(sectionId) {
    return customLayouts[sectionId] || baseLayouts[sectionId];
  }

  function getLayoutCapacity(sectionId) {
    const layout = getLayout(sectionId);
    if (layout) return layout.rows * layout.cols * layout.stack;
    const base = baseLayouts[sectionId];
    if (base) return base.rows * base.cols * base.stack;
    return 0;
  }
// Normalize for member names / membership numbers / general text
function normalizeTextKey(str) {
  if (!str) return "";
  return String(str)
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " "); // collapse multiple spaces to one
}

// Normalize tire sizes for search: ignore spaces, uppercase (e.g. 225/65R17)
function normalizeTireSize(str) {
  if (!str) return "";
  return String(str)
    .replace(/\s+/g, "")   // remove all spaces
    .toUpperCase();
}

// Normalize brand / type: ignore leading/trailing spaces & case, collapse inner spaces
function normalizeBrandOrType(str) {
  if (!str) return "";
  return String(str)
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

  function hasSubStacks(sectionId) {
    const layout = getLayout(sectionId);
    return layout && layout.stack === 8;
  }

  function getEffectiveStackKey(stackKey, sectionId) {
    if (!stackKey || !sectionId) return null;
    if (!hasSubStacks(sectionId)) return stackKey;
    return `${stackKey}::${selectedSubStack}`;
  }

  const selectedSection = useMemo(
    () => sections.find((s) => s.id === selectedSectionId) || null,
    [selectedSectionId]
  );

  const { totalCapacity, totalInUse } = useMemo(() => {
  const activeConnexIds = connexIds.slice(0, connexCount);

  let capacity = 0;
  let inUse = 0;

  sections.forEach((sec) => {
    // skip connexes that are not in use
    if (sec.group === "connex-row" && !activeConnexIds.includes(sec.id)) {
      return;
    }

    const cap = getLayoutCapacity(sec.id);
    capacity += cap;

    const { inUse: sectionInUse } = getSectionOccupancy(sec.id);
    inUse += sectionInUse;
  });

  return { totalCapacity: capacity, totalInUse: inUse };
}, [customLayouts, connexCount, stackDetails]);
<div className="panel-small">
  Overall tires in use (all sections, including connexes):{" "}
  <strong>{totalInUse}</strong> / <strong>{totalCapacity}</strong>{" "}
  tires
  {totalCapacity > 0 && (
    <>
      {" "}
      – <strong>{totalCapacity - totalInUse}</strong> empty slots
    </>
  )}
</div>
{lastChangeAt && (
  <div className="panel-small">
    Data is auto-saved on this computer. Last change:{" "}
    <strong>{new Date(lastChangeAt).toLocaleString()}</strong>
  </div>
)}



  // When section changes, reset stack + layout form
  useEffect(() => {
    setSelectedStackKey(null);
    setSelectedSubStack("bottom");
    setForm(emptyStackForm);

    if (selectedSectionId) {
      const layout = getLayout(selectedSectionId);
      if (layout) {
        setLayoutForm({
          rows: String(layout.rows),
          cols: String(layout.cols),
          stack: String(layout.stack),
        });
      } else {
        setLayoutForm({ rows: "", cols: "", stack: "" });
      }
    }
  }, [selectedSectionId]);

  // When stack/sub-stack changes, load form
  useEffect(() => {
    const effectiveKey = getEffectiveStackKey(
      selectedStackKey,
      selectedSectionId,searchMode
    );
    if (!effectiveKey) {
      setForm(emptyStackForm);
      return;
    }
    const existing = stackDetails[effectiveKey] || {};

    const existingDotSet =
      Array.isArray(existing.dotSet) && existing.dotSet.length === 4
        ? existing.dotSet
        : ["", "", "", ""];

    setForm({
      ...emptyStackForm,
      memberName: existing.memberName || "",
      membershipNumber: existing.membershipNumber || "",
      tireSize: existing.tireSize || "",
      tireBrand: existing.tireBrand || "",
      tireType: existing.tireType || "",
      dotPrefix: existing.dotPrefix || "",
      dotSingle: existing.dotSingle || existing.dotDate || "",
      dotSet: existingDotSet,
      notes: existing.notes || "", 
    });
  }, [selectedStackKey, selectedSubStack, stackDetails, selectedSectionId]);

  function handleSectionClick(id) {
    setSelectedSectionId(id);
    if (!selectedStackKey || !selectedStackKey.startsWith(id + "::")) {
      setSelectedStackKey(null);
      setSelectedSubStack("bottom");
    }
  }

 function handleFormChange(field, value) {
  setForm((prev) => ({ ...prev, [field]: value }));
}



  function getStackMode(effectiveKey) {
    const current = stackDetails[effectiveKey];
    return current?.mode === "live" ? "live" : "member";
  }

  function toggleStackMode() {
    const effectiveKey = getEffectiveStackKey(
      selectedStackKey,
      selectedSectionId
    );
    if (!effectiveKey) return;

    const oldDetails = stackDetails[effectiveKey] || {};
    const currentMode = oldDetails.mode === "live" ? "live" : "member";
    const nextMode = currentMode === "live" ? "member" : "live";
    const newDetails = { ...oldDetails, mode: nextMode };

    setStackDetails((prev) => ({
      ...prev,
      [effectiveKey]: newDetails,
    }));
    setMembershipMap((prev) =>
      updateMembershipIndex(oldDetails, newDetails, effectiveKey, prev)
    );
    
  }

  function handleSaveDetails() {
    const effectiveKey = getEffectiveStackKey(
      selectedStackKey,
      selectedSectionId
    );
    if (!effectiveKey || !selectedSectionId) return;

    const cleanedMemberName = form.memberName.trim();
    const cleanedMembership = form.membershipNumber.trim();
    const cleanedTireSize = form.tireSize.trim();
    const cleanedBrand = form.tireBrand.trim();
    const cleanedType = form.tireType.trim();
    const dotPrefix = form.dotPrefix.trim();
const notes = form.notes.trim();
    const layout = getLayout(selectedSectionId);
    const stackHeight = layout ? layout.stack : null;
    const withSubs = layout && layout.stack === 8;

    let tiresPerLocation = stackHeight || 1;
    if (withSubs && stackHeight) {
      tiresPerLocation = stackHeight / 2; // 8-stack split into 4/4
    }
    const isFourTireLocation = tiresPerLocation === 4;

    const dotSingle = form.dotSingle.trim();
    const dotSet = Array.isArray(form.dotSet)
      ? form.dotSet.map((v) => v.trim())
      : ["", "", "", ""];

    const oldDetails = stackDetails[effectiveKey] || {};
const currentMode = getStackMode(effectiveKey);

const newDetails = {
  ...oldDetails, // keep any existing fields we don't touch
  mode: currentMode,
  memberName: cleanedMemberName,
  membershipNumber: cleanedMembership,
  tireSize: cleanedTireSize,
  tireBrand: cleanedBrand,
  tireType: cleanedType,
  dotPrefix,
  dotSingle: isFourTireLocation ? "" : dotSingle,
  dotSet: isFourTireLocation ? dotSet : ["", "", "", ""],
  notes,
  savedAt: new Date().toISOString(), // <--- NEW: last updated timestamp
};


    setStackDetails((prev) => ({
      ...prev,
      [effectiveKey]: newDetails,
    }));
    setMembershipMap((prev) =>
      updateMembershipIndex(oldDetails, newDetails, effectiveKey, prev)
    );
  }

  function handleClearStack() {
    const effectiveKey = getEffectiveStackKey(
      selectedStackKey,
      selectedSectionId
    );
    if (!effectiveKey) return;

    const oldDetails = stackDetails[effectiveKey] || null;

    setStackDetails((prev) => {
      const copy = { ...prev };
      delete copy[effectiveKey];
      return copy;
    });

    setMembershipMap((prev) =>
      updateMembershipIndex(oldDetails, null, effectiveKey, prev)
    );

    setForm(emptyStackForm);
  }
  function handleClearSection(sectionId) {
    if (!window.confirm(`Clear ALL stacks in ${getSectionDisplayId(sectionId)}?`))
      return;

    const newDetails = {};
    let newMembershipMap = { ...membershipMap };

    for (const [key, details] of Object.entries(stackDetails)) {
      if (key.startsWith(sectionId + "::")) {
        // remove from membership index
        newMembershipMap = updateMembershipIndex(
          details,
          null,
          key,
          newMembershipMap
        );
      } else {
        newDetails[key] = details;
      }
    }

    setStackDetails(newDetails);
    setMembershipMap(newMembershipMap);
    if (selectedSectionId === sectionId) {
      setSelectedStackKey(null);
      setForm(emptyStackForm);
    }
  }
  function handleClearAllData() {
  const ok = window.confirm(
    "Clear ALL stacks in ALL sections?\n\n" +
      "This will remove all member storage and live inventory data.\n" +
      "Layouts and connex count will stay the same."
  );
  if (!ok) return;

  // wipe all stack-level data
  setStackDetails({});
  setMembershipMap({});

  // reset selection + form
  setSelectedSectionId(null);
  setSelectedStackKey(null);
  setSelectedSubStack("bottom");
  setForm(emptyStackForm);
  setSearchMatches([]);
  setSearchCycleIndex(0);
  setLastSearchQuery("");
  setSearchMessage("All stacks cleared.");
}

 function handleFillNextThree() {
  if (!isEditMode) return;   // respect View only mode

  const effectiveKey = getEffectiveStackKey(
    selectedStackKey,
    selectedSectionId
  );
  if (!effectiveKey || !selectedSectionId) return;

  const layout = getLayout(selectedSectionId);
  if (!layout) return;

  const { cols } = layout;

  const baseLabel = selectedStackKey.split("::")[1];
  const match = /^R(\d+)-C(\d+)$/.exec(baseLabel || "");
  if (!match) return;

  const r = parseInt(match[1], 10);
  let c = parseInt(match[2], 10);

  const sourceDetails = stackDetails[effectiveKey];
  if (!sourceDetails) return;

  const ok = window.confirm(
    "Fill the next 3 stacks in this row with the same details? " +
      "This will overwrite any existing data in those stacks."
  );
  if (!ok) return;

  let newDetails = { ...stackDetails };
  let newMembershipMap = { ...membershipMap };

  for (let i = 1; i <= 3; i++) {
    const newC = c + i;
    if (newC > cols) break;

    const baseKey = `${selectedSectionId}::R${r}-C${newC}`;
    const destKey = getEffectiveStackKey(baseKey, selectedSectionId);

    const oldDetails = newDetails[destKey] || null;
    const copy = { ...sourceDetails };

    newDetails[destKey] = copy;
    newMembershipMap = updateMembershipIndex(
      oldDetails,
      copy,
      destKey,
      newMembershipMap
    );
  }

  setStackDetails(newDetails);
  setMembershipMap(newMembershipMap);
}


  function handleCopyFromStack() {
    const effectiveKey = getEffectiveStackKey(
      selectedStackKey,
      selectedSectionId
    );
    if (!effectiveKey) return;
    const existing = stackDetails[effectiveKey];
    if (!existing) return;
    setClipboard({ ...existing });
  }

  function handlePasteToStack() {
    if (!clipboard) return;
    const effectiveKey = getEffectiveStackKey(
      selectedStackKey,
      selectedSectionId
    );
    if (!effectiveKey) return;

    const oldDetails = stackDetails[effectiveKey] || {};
    const mode = clipboard.mode === "live" ? "live" : "member";
    const newDetails = { ...clipboard, mode };

    setStackDetails((prev) => ({
      ...prev,
      [effectiveKey]: newDetails,
    }));
    setMembershipMap((prev) =>
      updateMembershipIndex(oldDetails, newDetails, effectiveKey, prev)
    );
  }

  function handleLayoutFormChange(field, value) {
    setLayoutForm((prev) => ({ ...prev, [field]: value }));
  }

  function handleSaveLayout() {
    if (!selectedSectionId) return;
    const rows = parseInt(layoutForm.rows, 10);
    const cols = parseInt(layoutForm.cols, 10);
    const stack = parseInt(layoutForm.stack, 10);
    if (!rows || !cols || !stack) return;

    setCustomLayouts((prev) => ({
      ...prev,
      [selectedSectionId]: { rows, cols, stack },
    }));
  }

  function focusSection(sectionId) {
    const el = document.getElementById(sectionId);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }

  function goToStack(effectiveKey) {
    if (!effectiveKey) return;
    const parts = effectiveKey.split("::");
    const sectionId = parts[0];
    const baseKey = parts.slice(0, 2).join("::");
    const maybeSub = parts[2];

    setSelectedSectionId(sectionId);
    setSelectedStackKey(baseKey);
    if (maybeSub === "top" || maybeSub === "bottom") {
      setSelectedSubStack(maybeSub);
    } else {
      setSelectedSubStack("bottom");
    }
    focusSection(sectionId);
  }
function clearAllSearch() {
  // Clear member search bar
  setSearchTerm("");

  // Clear live inventory fields (only if you added these states)
  setLiveSearchSize && setLiveSearchSize("");
  setLiveSearchBrand && setLiveSearchBrand("");
  setLiveSearchType && setLiveSearchType("");

  // Clear results / highlights / cycling
  setSearchMatches([]);
  setSearchCycleIndex(0);
  setLastSearchQuery("");
  setSearchMessage("");

  // Optionally also clear selection of stack
  // setSelectedStackKey(null);
  // setSelectedSubStack("bottom");
}

   function handleSearch() {
       const raw = searchTerm.trim();
    if (!raw) {
      setSearchMessage("");
      return;
    }
    const key = normalizeTextKey(raw);


    // --- build matches fresh every time ---
    let matches = [];
    const entry = membershipMap[key];
    if (entry) {
      if (Array.isArray(entry)) matches = entry.slice();
      else matches = [entry];
    }

    // Scan all stacks (safety / future-proof)
    for (const [effKey, details] of Object.entries(stackDetails)) {
      if (!details || details.mode !== "member") continue;
            const name = normalizeTextKey(details.memberName || "");
      const mem = normalizeTextKey(details.membershipNumber || "");
      if (name === key || mem === key) {
        matches.push(effKey);
      }

    }

    matches = Array.from(new Set(matches));

    // If no stack match, maybe it's a section ID
    if (matches.length === 0) {
      const matchSection = sections.find((s) => {
  const baseId = s.id.toLowerCase();
  const displayId = getSectionDisplayId(s.id).toLowerCase();
  return baseId === key || displayId === key;
});

      if (matchSection) {
        setLastSearchQuery(key);
        setSearchMatches([]);
        setSearchCycleIndex(0);
        setSelectedSectionId(matchSection.id);
        setSelectedStackKey(null);
        setSelectedSubStack("bottom");
        focusSection(matchSection.id);
        setSearchMessage(
          `Jumped to section ${getSectionDisplayId(matchSection.id)}.`
        );
        return;
      }

      setLastSearchQuery(key);
      setSearchMatches([]);
      setSearchCycleIndex(0);
      setSearchMessage(`No tires found for "${raw}".`);
      return;
    }

    // We have at least one stack match
    let nextIndex = 0;
    if (key === lastSearchQuery && searchMatches.length > 0) {
      nextIndex = (searchCycleIndex + 1) % matches.length;
    }

    setLastSearchQuery(key);
    setSearchMatches(matches);
    setSearchCycleIndex(nextIndex);
    goToStack(matches[nextIndex]);

    setSearchMessage(
      matches.length === 1
        ? `Found 1 stack for "${raw}".`
        : `Found ${matches.length} stacks for "${raw}". Press Enter again to cycle.`
    );
  }
  function handleLiveSearch() {
        const size = normalizeTireSize(liveSearchSize);
    const brand = normalizeBrandOrType(liveSearchBrand);
    const type = normalizeBrandOrType(liveSearchType);


    if (!size && !brand && !type) {
      setSearchMessage(
        "Enter at least tire size, brand, or specific tire to search live inventory."
      );
      return;
    }

    // build a key so "+" and Enter can cycle through the same query
    const queryKey = `live|${size}|${brand}|${type}`;

    let matches = [];

    for (const [effKey, details] of Object.entries(stackDetails)) {
      if (!details || details.mode !== "live") continue;

            const s = normalizeTireSize(details.tireSize || "");
      const b = normalizeBrandOrType(details.tireBrand || "");
      const t = normalizeBrandOrType(details.tireType || "");


      // size must be exact if provided
      if (size && s !== size) continue;
      // brand / type can be partial matches
      if (brand && !b.includes(brand)) continue;
      if (type && !t.includes(type)) continue;

      matches.push(effKey);
    }

    if (matches.length === 0) {
      setLastSearchQuery(queryKey);
      setSearchMatches([]);
      setSearchCycleIndex(0);
      setSearchMessage("No live inventory stacks match those filters.");
      return;
    }

    // cycle through if same query as last time
    let nextIndex = 0;
    if (lastSearchQuery === queryKey && searchMatches.length > 0) {
      nextIndex = (searchCycleIndex + 1) % matches.length;
    }

    setLastSearchQuery(queryKey);
    setSearchMatches(matches);
    setSearchCycleIndex(nextIndex);
    goToStack(matches[nextIndex]);

    const descParts = [];
    if (size) descParts.push(size.toUpperCase());
    if (brand) descParts.push(brand);
    if (type) descParts.push(type);
    const desc = descParts.join(" / ") || "filters";

    setSearchMessage(
      matches.length === 1
        ? `Found 1 live stack for ${desc}.`
        : `Found ${matches.length} live stacks for ${desc}. Press Enter or + again to cycle.`
    );
  }



  function renderSectionSlotGrid(sectionId) {
    const layout = getLayout(sectionId);
    if (!layout) return null;

    const { rows, cols } = layout;
    const totalCells = rows * cols;
    const hasSubs = layout.stack === 8;

    const fourColumnSections = [
      "R2-Mid",
      "R2-Top",
      "R3-Mid",
      "S2L",
      "S2M",
      "S2R",
      "C1",
      "C2",
      "C3",
      "C4",
      "C5",
    ];
    const twoColumnSections = ["S1L", "S1M", "S1R"];

       let visualCols = cols;

    if (fourColumnSections.includes(sectionId)) {
      visualCols = 4;
    } else if (twoColumnSections.includes(sectionId)) {
      visualCols = 2;
    } else if (rows <= 2 && totalCells > 10) {
      visualCols = 2;
    }

    // R1-Low should be a vertical single column
    if (sectionId === "R1-Low") {
      visualCols = 1;
    }

    let slotWidth;
    if (sectionId === "R3-Low") {
      slotWidth = 28;           // narrow so 5 columns fit
    } else if (visualCols >= 4) {
      slotWidth = 32;
    } else if (visualCols === 1) {
      slotWidth = 40;
    } else {
      slotWidth = 36;
    }

    return (
      <div
        className="section-slot-grid"
        style={{
          gridTemplateColumns: `repeat(${visualCols}, ${slotWidth}px)`,
        }}
      >
               {Array.from({ length: totalCells }, (_, index) => {
          const r = Math.floor(index / cols) + 1;
          const c = (index % cols) + 1;
          const cellLabel = `R${r}-C${c}`;
          const baseStackKey = `${sectionId}::${cellLabel}`;
          const isBaseSelected = selectedStackKey === baseStackKey;

          // colors for fills
          const liveFill = "#e0ffe5";   // light green
          const memberFill = "#ffc8c8";

          const emptyFill = "#ffffff";

          let slotBackgroundStyle = {};
          let anyLive = false;
          let anyMember = false;

          if (hasSubs) {
            // stacks of 8 → top & bottom halves
            const topKey = `${baseStackKey}::top`;
            const bottomKey = `${baseStackKey}::bottom`;
            const topDetails = stackDetails[topKey];
            const bottomDetails = stackDetails[bottomKey];

            const topHas = stackHasData(topDetails);
            const bottomHas = stackHasData(bottomDetails);

            if (topHas || bottomHas) {
              const topMode =
                topDetails?.mode === "live" ? "live" : "member";
              const bottomMode =
                bottomDetails?.mode === "live" ? "live" : "member";

              const topColor = topHas
                ? topMode === "live"
                  ? liveFill
                  : memberFill
                : emptyFill;

              const bottomColor = bottomHas
                ? bottomMode === "live"
                  ? liveFill
                  : memberFill
                : emptyFill;

              // bottom half = lower stack, top half = upper stack
              slotBackgroundStyle.background = `linear-gradient(to top, ${bottomColor} 0 50%, ${topColor} 50% 100%)`;

              if (topHas && topMode === "live") anyLive = true;
              if (bottomHas && bottomMode === "live") anyLive = true;
              if (topHas && topMode === "member") anyMember = true;
              if (bottomHas && bottomMode === "member") anyMember = true;
            }
          } else {
            // normal stacks (no sub-stacks)
            const effKey = baseStackKey;
            const details = stackDetails[effKey];
            if (stackHasData(details)) {
              const mode = details?.mode === "live" ? "live" : "member";
              if (mode === "live") {
                slotBackgroundStyle.background = liveFill;
                anyLive = true;
              } else {
                slotBackgroundStyle.background = memberFill;
                anyMember = true;
              }
            }
          }

          const isSearchMatch = searchMatches.some((k) => {
            const parts = k.split("::");
            const kSection = parts[0];
            const kBase = parts.slice(0, 2).join("::");
            return kSection === sectionId && kBase === baseStackKey;
          });

          let slotClass = "section-slot";
          if (isBaseSelected) slotClass += " section-slot-selected";
          if (isSearchMatch) slotClass += " section-slot-match";
          if (anyLive && !anyMember) slotClass += " section-slot-live";
          else if (!anyLive && anyMember) slotClass += " section-slot-member";
          else if (anyLive && anyMember) slotClass += " section-slot-mixed";

          return (
            <button
              type="button"
              key={baseStackKey}
              className={slotClass}
              style={slotBackgroundStyle}
              onClick={(e) => {
                e.stopPropagation();
                setSelectedSectionId(sectionId);
                setSelectedStackKey(baseStackKey);
                setSelectedSubStack("bottom");
              }}
            >
              {r}-{c}
            </button>
          );
        })}

      </div>
    );
  }

  function renderDetailsPanel() {
    if (!selectedSectionId || !selectedSection) {
      return (
        <div className="panel">
          <h2>No section selected</h2>
          <p className="panel-small">
            Click any colored section in the map to open its layout and select
            an exact stack.
          </p>
        </div>
      );
    }

    const baseLabel = selectedStackKey
      ? selectedStackKey.split("::")[1]
      : null;

    const layout = getLayout(selectedSection.id);
    const stackHeight = layout ? layout.stack : null;
    const hasSubs = layout && layout.stack === 8;

    let tiresPerLocation = stackHeight || 1;
    if (hasSubs && stackHeight) {
      tiresPerLocation = stackHeight / 2;
    }
    const isFourTireLocation = tiresPerLocation === 4;

    const effectiveKey = getEffectiveStackKey(
      selectedStackKey,
      selectedSection.id
    );
    const currentStackDetails =
      (effectiveKey && stackDetails[effectiveKey]) || null;
    const currentMode = effectiveKey ? getStackMode(effectiveKey) : "member";
    const isConnexSection =
  selectedSection && selectedSection.group === "connex-row";
const currentConnexLabel = isConnexSection
  ? connexLabels[selectedSection.id] || ""
  : "";

    const sizePattern = /^\d{3}\/\d{2}R\d{2}$/i;
    let savedAtText = null;
if (currentStackDetails && currentStackDetails.savedAt) {
  try {
    savedAtText = new Date(
      currentStackDetails.savedAt
    ).toLocaleString();
  } catch (e) {
    savedAtText = null;
  }
}

    const showSizeWarning =
      form.tireSize.trim() !== "" && !sizePattern.test(form.tireSize.trim());

    const dotPattern = /^\d{4}$/;
    const showDotSingleWarning =
      !isFourTireLocation &&
      form.dotSingle.trim() !== "" &&
      !dotPattern.test(form.dotSingle.trim());

    const showDotSetWarning =
      isFourTireLocation &&
      form.dotSet.some((v) => v && !dotPattern.test(v.trim()));

    const membershipRequiredWarning =
      currentMode === "member" &&
      baseLabel &&
      form.membershipNumber.trim() === "";

    const sizeRequiredWarning =
      currentMode === "member" &&
      baseLabel &&
      form.tireSize.trim() === "";

    return (
      <div className="panel">
       <h2>
  {getSectionDisplayId(selectedSection.id)}
  {isConnexSection && currentConnexLabel
    ? ` – ${currentConnexLabel}`
    : ""}
</h2>

        <p>
          <strong>Capacity:</strong> {getLayoutCapacity(selectedSection.id)}{" "}
          tires
        </p>
        <div className="panel-small">
          Type:{" "}
          {layout
            ? `${layout.rows} row(s) × ${layout.cols} positions × stack of ${layout.stack} tires`
            : "No detailed layout set"}
        </div>

        {editLayoutsMode && (
          <div className="layout-edit">
            <h3>Layout dimensions for this section</h3>
            <div className="assign-row">
              <label>
                Rows
                <input
                  className="assign-input small"
                  value={layoutForm.rows}
                  onChange={(e) =>
                    handleLayoutFormChange("rows", e.target.value)
                  }
                />
              </label>
              <label>
                Columns
                <input
                  className="assign-input small"
                  value={layoutForm.cols}
                  onChange={(e) =>
                    handleLayoutFormChange("cols", e.target.value)
                  }
                />
              </label>
              <label>
                Stack height
                <input
                  className="assign-input small"
                  value={layoutForm.stack}
                  onChange={(e) =>
                    handleLayoutFormChange("stack", e.target.value)
                  }
                />
              </label>
            </div>
            <button className="assign-btn" onClick={handleSaveLayout}>
              Save layout for this section
            </button>
          </div>
        )}

        <div className="assign-section">
          <h3>Stack info</h3>
          {!baseLabel && (
            <p className="panel-small">
              Click a small rectangle inside the selected section to pick the
              exact stack you&apos;re working on.
            </p>
          )}
          {baseLabel && (
            <p className="panel-small">
              Working stack: <strong>{baseLabel}</strong> in{" "}
              <strong>{getSectionDisplayId(selectedSection.id)}</strong>
              {hasSubs && (
                <>
                  {" "}
                  •{" "}
                  <strong>
                    {selectedSubStack === "top" ? "Upper" : "Lower"} stack
                  </strong>
                </>
              )}
              {stackHeight && (
                <>
                  {" "}
                  • holds {stackHeight} tires (~
                  {Math.round(stackHeight / 4)} sets of 4)
                </>
              )}
              <br />
              Mode:{" "}
              <strong>
                {currentMode === "live"
                  ? "Live inventory (size/brand/type & DOT)"
                  : "Member storage"}
              </strong>
            </p>
            
          )}
          {isConnexSection && (
  <div className="assign-row">
    <label>
      Connex label (optional)
      <input
        className="assign-input"
        value={currentConnexLabel}
        onChange={(e) => {
          const value = e.target.value;
          setConnexLabels((prev) => {
            const copy = { ...prev };
            if (value.trim() === "") {
              delete copy[selectedSection.id]; // remove label when cleared
            } else {
              copy[selectedSection.id] = value;
            }
            return copy;
          });
        }}
        placeholder="e.g., Back lot winter connex"
        readOnly={!isEditMode}
      />
    </label>
  </div>
)}

{savedAtText && (
  <div className="panel-small">
    Last updated: <strong>{savedAtText}</strong>
  </div>
)}

          {baseLabel && hasSubs && (
            <div className="substack-toggle-row">
              <button
                type="button"
                className={
                  "substack-pill" +
                  (selectedSubStack === "top" ? " substack-pill-active" : "")
                }
                onClick={() => setSelectedSubStack("top")}
              >
                Upper stack
              </button>
              <button
                type="button"
                className={
                  "substack-pill" +
                  (selectedSubStack === "bottom"
                    ? " substack-pill-active"
                    : "")
                }
                onClick={() => setSelectedSubStack("bottom")}
              >
                Lower stack
              </button>
            </div>
          )}

          {baseLabel && (
            <>
              <div className="mode-toggle-row">
                <button
                  type="button"
                  className={
                    "stack-mode-pill" +
                    (currentMode === "live"
                      ? " stack-mode-live"
                      : " stack-mode-member")
                  }
                  onClick={toggleStackMode}
                >
                  {currentMode === "live"
                    ? "Switch to Member storage"
                    : "Switch to Live inventory"}
                </button>
              </div>

              {currentMode === "member" && (
                <>
                  <div className="assign-row">
                    <label>
                      Member name
                      <input
                        className="assign-input"
                        value={form.memberName}
                        onChange={(e) =>
                          handleFormChange("memberName", e.target.value)
                        }
                        placeholder="e.g., John Smith"
                        readOnly={!isEditMode}
                      />
                    </label>
                  </div>
                                   <div className="assign-row">
                    <label>
                      Membership #
                      <input
                        className={
                          "assign-input" +
                          (membershipRequiredWarning ? " input-warning" : "")
                        }
                        value={form.membershipNumber}
                        onChange={(e) =>
                          handleFormChange(
                            "membershipNumber",
                            e.target.value
                          )
                        }
                        placeholder="e.g., 123456"
                        readOnly={!isEditMode}
                      />
                      {membershipRequiredWarning && (
                        <div className="field-warning">
                          Recommended: enter membership # for member storage.
                        </div>
                      )}
                    </label>
                  </div>

                </>
              )}

                            <div className="assign-row">
                <label>
                  Tire size
                  <input
                    className={
                      "assign-input" +
                      (sizeRequiredWarning ? " input-warning" : "")
                    }
                    value={form.tireSize}
                    onChange={(e) =>
                      handleFormChange("tireSize", e.target.value)
                    }
                    placeholder="e.g., 225/65R17"
                    readOnly={!isEditMode}
                  />
                  {sizeRequiredWarning && (
                    <div className="field-warning">
                      Recommended: enter tire size for member storage.
                    </div>
                  )}
                  {showSizeWarning && !sizeRequiredWarning && (
                    <div className="field-warning">
                      Format looks unusual; typical: 225/65R17.
                    </div>
                  )}
                </label>
              </div>

              <div className="assign-row">
                <label>
                  Tire brand
                  <input
                    className="assign-input"
                    value={form.tireBrand}
                    onChange={(e) =>
                      handleFormChange("tireBrand", e.target.value)
                    }
                    placeholder="e.g., Michelin"
                    readOnly={!isEditMode}
                  />
                </label>
              </div>
              <div className="assign-row">
                <label>
                  Specific tire type
                  <input
                    className="assign-input"
                    value={form.tireType}
                    onChange={(e) =>
                      handleFormChange("tireType", e.target.value)
                    }
                    placeholder="e.g., Defender2, X-Ice Snow"
                    readOnly={!isEditMode}
                  />
                </label>
              </div>
{isEditMode && baseLabel && (
  <div className="assign-row">
    <button
      type="button"
      className="assign-btn"
      onClick={() => setIsScanOpen(true)}
    >
      Scan tire label (camera)
    </button>
  </div>
)}


              {/* DOT fields */}
              <div className="assign-row">
                <label>
                  DOT prefix
                  
                  <input
                    className="assign-input"
                    value={form.dotPrefix}
                    onChange={(e) =>
                      handleFormChange("dotPrefix", e.target.value)
                    }
                    placeholder="e.g., 1A2B"
                    readOnly={!isEditMode}
                  />
                </label>
              </div>

              {isFourTireLocation ? (
                <div className="assign-row">
                  <label>
                    DOT last 4 (4 tires)
                    <div className="dot-last4-row">
                      {form.dotSet.map((val, idx) => (
                        <input
                          key={idx}
                          className="assign-input dot-input"
                          value={val}
                          onChange={(e) => {
                            const next = [...form.dotSet];
                            next[idx] = e.target.value.slice(0, 4);
                            handleFormChange("dotSet", next);
                          }}
                          maxLength={4}
                          placeholder="2524"
                          readOnly={!isEditMode}
                        />
                      ))}
                    </div>
                  </label>
                </div>
                
              ) : (
                <div className="assign-row">
                  <label>
                    DOT last 4
                    <input
                      className="assign-input"
                      value={form.dotSingle}
                      onChange={(e) =>
                        handleFormChange(
                          "dotSingle",
                          e.target.value.slice(0, 4)
                        )
                      }
                      maxLength={4}
                      placeholder="2524"
                      readOnly={!isEditMode}
                    />
                  </label>
                </div>
                
              )}
<div className="assign-row">
  <label>
    Notes
    <textarea
      className="assign-input notes-input"
      rows={3}
      value={form.notes}
      onChange={(e) =>
        handleFormChange("notes", e.target.value)
      }
      placeholder="e.g., keep bags with tires, mbr picking up tires tomorrow"
      readOnly={!isEditMode}
    />
  </label>
</div>

              <div className="copy-row">
                <button
                  type="button"
                  className="assign-btn"
                  onClick={handleCopyFromStack}
                >
                  Copy this stack
                </button>
                <button
                  type="button"
                  className="assign-btn"
                  disabled={!clipboard}
                  onClick={handlePasteToStack}
                >
                  Paste to this stack
                </button>
              </div>
              {clipboard && (
                <p className="panel-small">
                  A stack is copied. Pasting will overwrite this stack&apos;s
                  info with the copied size/brand/type, DOT, and mode.
                </p>
              )}

                            <div className="copy-row">
                <button className="assign-btn" onClick={handleSaveDetails}>
                  Save details for this stack
                </button>
                <button
                  className="assign-btn"
                  type="button"
                  onClick={handleClearStack}
                >
                  Clear stack (tires picked up)
                </button>
                <button
                  className="assign-btn"
                  type="button"
                  onClick={handleFillNextThree}
                  disabled={!selectedStackKey}
                >
                  Fill next 3 stacks in row
                </button>
                <button
                  className="assign-btn"
                  type="button"
                  onClick={() => handleClearSection(selectedSection.id)}
                >
                  Clear entire section
                </button>
                {!isEditMode && (
  <div className="panel-small" style={{ color: "#b71c1c", marginTop: 4 }}>
    View only – switch to <strong>Edit mode</strong> in the top-right
    to make changes.
  </div>
)}

              </div>


              <div className="current-details">
                <h4>Saved for this stack:</h4>
                {currentStackDetails &&
                (currentStackDetails.memberName ||
                  currentStackDetails.membershipNumber ||
                  currentStackDetails.tireSize ||
                  currentStackDetails.tireBrand ||
                  currentStackDetails.tireType ||
                  currentStackDetails.dotPrefix ||
                  currentStackDetails.dotSingle ||
                  (Array.isArray(currentStackDetails.dotSet) &&
                    currentStackDetails.dotSet.some(Boolean))) ? (
                  <ul>
                    {currentStackDetails.notes && (
  <li>
    <strong>Notes:</strong> {currentStackDetails.notes}
  </li>
)}

                    {currentMode === "member" &&
                      currentStackDetails.memberName && (
                        <li>
                          <strong>Member:</strong>{" "}
                          {currentStackDetails.memberName}
                        </li>
                      )}
                    {currentMode === "member" &&
                      currentStackDetails.membershipNumber && (
                        <li>
                          <strong>Membership #:</strong>{" "}
                          {currentStackDetails.membershipNumber}
                        </li>
                      )}
                    {currentStackDetails.tireSize && (
                      <li>
                        <strong>Size:</strong>{" "}
                        {currentStackDetails.tireSize}
                      </li>
                    )}
                    {currentStackDetails.tireBrand && (
                      <li>
                        <strong>Brand:</strong>{" "}
                        {currentStackDetails.tireBrand}
                      </li>
                    )}
                    {currentStackDetails.tireType && (
                      <li>
                        <strong>Type:</strong>{" "}
                        {currentStackDetails.tireType}
                      </li>
                    )}
                    {(currentStackDetails.dotPrefix ||
                      currentStackDetails.dotSingle ||
                      (Array.isArray(currentStackDetails.dotSet) &&
                        currentStackDetails.dotSet.some(Boolean))) && (
                      <li>
                        <strong>DOT:</strong>{" "}
                        {[
                          currentStackDetails.dotPrefix,
                          currentStackDetails.dotSingle,
                          ...(Array.isArray(currentStackDetails.dotSet)
                            ? currentStackDetails.dotSet.filter(Boolean)
                            : []),
                        ]
                          .filter(Boolean)
                          .join(" | ")}
                      </li>
                    )}
                  </ul>
                ) : (
                  <span className="panel-small">
                    No details saved yet for this stack.
                  </span>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    );
  }

  function renderGroup(groupId, label, groupClassName) {
    const groupSections = sections.filter((s) => s.group === groupId);
    return (
      <div className={`group ${groupClassName}`} id={groupId} key={groupId}>
        <div className="group-label">{label}</div>
        {groupSections.map((sec) => {
          const isSelected = selectedSectionId === sec.id;
          return (
            <div
              key={sec.id}
              id={sec.id}
              className={"box" + (isSelected ? " highlight" : "")}
              style={{ backgroundColor: sec.color }}
              onClick={() => handleSectionClick(sec.id)}
            >
                           <div className="box-header">
  <span className="box-id">
    {getSectionDisplayId(sec.id)}
    {connexLabels[sec.id] && (
      <span className="connex-extra-label">
        {" "}- {connexLabels[sec.id]}
      </span>
    )}
  </span>
  <span className="box-cap">
    Capacity: {getLayoutCapacity(sec.id)}
  </span>
</div>


              {/* NEW: occupancy */}
              {(() => {
                const { inUse, empty } = getSectionOccupancy(sec.id);
                return (
                  <div className="box-occupancy">
                    In use: {inUse} &nbsp; | &nbsp; Empty: {empty}
                  </div>
                );
              })()}

              {isSelected && renderSectionSlotGrid(sec.id)}
            </div>
          );
        })}
      </div>
    );
  }

  function renderConnexRow() {
    const allConnex = sections.filter((s) => s.group === "connex-row");
    const visibleConnex = allConnex.slice(0, connexCount);

    return (
      <div className="connex-row-wrapper">
        <span className="connex-label">Outside Connexes:</span>
        <div className="connex-row">
          {visibleConnex.map((sec) => {
            const isSelected = selectedSectionId === sec.id;
            return (
              <div
                key={sec.id}
                id={sec.id}
                className={
                  "box small-box" + (isSelected ? " highlight" : "")
                }
                style={{ backgroundColor: sec.color }}
                onClick={() => handleSectionClick(sec.id)}
              >
                <div className="box-header">
                  <span className="box-id">
                    {getSectionDisplayId(sec.id)}
                  </span>
                  <span className="box-cap">
                    Capacity: {getLayoutCapacity(sec.id)}
                  </span>
                </div>
                {isSelected && renderSectionSlotGrid(sec.id)}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

 // Arrow key + keypad shortcuts
useEffect(() => {
  function onKeyDown(e) {
    const tag = e.target.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || e.target.isContentEditable) {
      return;
    }

    // ---------- Global shortcuts (no stack selection required) ----------

    // "+" or NumpadAdd – repeat the last search (member vs live)
    if (e.key === "+" || e.code === "NumpadAdd") {
      e.preventDefault();
      if (searchMode === "member") {
        handleSearch();
      } else {
        handleLiveSearch();
      }
      return;
    }

    // From here down, we need a selected section + stack
    if (!selectedSectionId || !selectedStackKey) return;

    const layout = getLayout(selectedSectionId);
    if (!layout) return;

    const { rows, cols } = layout;

    const baseLabel = selectedStackKey.split("::")[1];
    if (!baseLabel) return;

    const match = /^R(\d+)-C(\d+)$/.exec(baseLabel);
    if (!match) return;

    let r = parseInt(match[1], 10);
    let c = parseInt(match[2], 10);

    // ---------- Stack-level keypad shortcuts ----------

    // Numpad7 – copy current stack
    if (e.code === "Numpad7") {
      e.preventDefault();
      handleCopyFromStack();
      return;
    }

    // Numpad9 – paste to current stack
    if (e.code === "Numpad9") {
      e.preventDefault();
      handlePasteToStack();
      return;
    }

    // Numpad1 – clear current stack
    if (e.code === "Numpad1") {
      e.preventDefault();
      handleClearStack();
      return;
    }

    // Numpad5 – toggle Live / Member mode
    if (e.code === "Numpad5") {
      e.preventDefault();
      toggleStackMode();
      return;
    }

    // For stacks of 8 (upper / lower)
    if (hasSubStacks(selectedSectionId)) {
      // Numpad8 – upper stack
      if (e.code === "Numpad8") {
        e.preventDefault();
        setSelectedSubStack("top");
        return;
      }
      // Numpad2 – lower stack
      if (e.code === "Numpad2") {
        e.preventDefault();
        setSelectedSubStack("bottom");
        return;
      }
    }

    // ---------- Arrow keys – follow the *visual* layout ----------

    const totalCells = rows * cols;

    // Figure out how many columns are shown on screen (visualCols),
    // matching renderSectionSlotGrid.
    let visualCols = cols;

    const fourColumnSections = [
      "R2-Mid",
      "R2-Top",
      "R3-Mid",
      "S2L",
      "S2M",
      "S2R",
      "C1",
      "C2",
      "C3",
      "C4",
      "C5",
    ];
    const twoColumnSections = ["S1L", "S1M", "S1R"];

    if (fourColumnSections.includes(selectedSectionId)) {
      visualCols = 4;
    } else if (twoColumnSections.includes(selectedSectionId)) {
      visualCols = 2;
    } else if (rows <= 2 && totalCells > 10) {
      visualCols = 2;
    }

    if (selectedSectionId === "R1-Low") {
      visualCols = 1;
    }

    // index in the underlying list of cells (0..totalCells-1)
    let index = (r - 1) * cols + (c - 1);
    let moved = false;

    switch (e.key) {
      case "ArrowLeft":
        // move left in the visual row
        if (index % visualCols !== 0) {
          index -= 1;
          moved = true;
        }
        break;

      case "ArrowRight":
        // move right in the visual row
        if (
          index % visualCols !== visualCols - 1 &&
          index < totalCells - 1
        ) {
          index += 1;
          moved = true;
        }
        break;

      case "ArrowUp":
        // move up one visual row
        if (index - visualCols >= 0) {
          index -= visualCols;
          moved = true;
        }
        break;

      case "ArrowDown":
        // move down one visual row
        if (index + visualCols < totalCells) {
          index += visualCols;
          moved = true;
        }
        break;

      default:
        break;
    }

    if (!moved) return;
    e.preventDefault();

    // Convert flat index back to the real (R, C) label
    const newR = Math.floor(index / cols) + 1;
    const newC = (index % cols) + 1;
    const newBaseKey = `${selectedSectionId}::R${newR}-C${newC}`;
    setSelectedStackKey(newBaseKey);
  }

  window.addEventListener("keydown", onKeyDown);
  return () => window.removeEventListener("keydown", onKeyDown);
}, [selectedSectionId, selectedStackKey, searchMode, stackDetails]);


  return (
    <div className="page">
      {/* HEADER */}
      <div className="header-row">
        <div>
          <h1>Tire Shop Layout Prototype</h1>
          <div className="subtitle">
            Search by <strong>member name</strong>,{" "}
            <strong>membership number</strong>, or{" "}
            <strong>section ID</strong> (R2-Mid, S1L, C2, etc.). Click a
            section to see all stacks in that section, then click a stack
            rectangle to edit info on the right. For stacks of 8 tires, use
            the Upper/Lower toggle to choose which half you&apos;re editing.
            Each stack can be Live inventory or Member storage. Searching a
            member with multiple sets will cycle through them if you press
            Enter again.
          </div>
          <div className="coord-note">
            Stack labels follow <strong>R(row)-C(column)</strong>. Long
            sections may be re-wrapped visually (2 or 4 columns) to fit
            inside each section box.
          </div>
          <div className="panel-small">
  Overall tires in use (all sections, including connexes):{" "}
  <strong>{totalInUse}</strong> / <strong>{totalCapacity}</strong>{" "}
  tires
  {totalCapacity > 0 && (
    <>
      {" "}
      – <strong>{totalCapacity - totalInUse}</strong> empty slots
    </>
  )}
</div>

{lastChangeAt && (
  <div className="panel-small">
    Data is auto-saved on this computer. Last change:{" "}
    <strong>{new Date(lastChangeAt).toLocaleString()}</strong>
  </div>
)}


        </div>

        {/* RIGHT SIDE – header controls */}
        <div className="header-controls">
  {/* NEW: View only / Edit toggle */}
  <button
    type="button"
    className={
      "edit-mode-toggle" + (isEditMode ? " edit-mode-on" : "")
    }
    onClick={() => setIsEditMode((v) => !v)}
  >
    {isEditMode ? "Edit mode" : "View only"}
  </button>

  <button
    className={
      "edit-layout-toggle" + (editLayoutsMode ? " active" : "")
    }
    onClick={() => setEditLayoutsMode((v) => !v)}
  >
    {editLayoutsMode ? "Done editing layouts" : "Edit layouts"}
  </button>

  {/* Connex controls */}
  <div className="connex-control">
    <span>Connexes in use: {connexCount}</span>
    <button
      type="button"
      onClick={() =>
        setConnexCount((c) => Math.max(0, Math.min(5, c - 1)))
      }
    >
      −
    </button>
    <button
      type="button"
      onClick={() =>
        setConnexCount((c) => Math.max(0, Math.min(5, c + 1)))
      }
    >
      +
    </button>
  </div>

  {/* Backup controls */}
  <div className="backup-controls">
    <button
      type="button"
      className="assign-btn"
      onClick={handleExportAll}
    >
      Export data
    </button>

    <button
      type="button"
      className="assign-btn"
      onClick={() => fileInputRef.current?.click()}
    >
      Import data
    </button>

    <button
      type="button"
      className="assign-btn danger-btn"
      onClick={handleClearAllData}
    >
      Clear ALL data
    </button>

    <input
      type="file"
      accept="application/json"
      ref={fileInputRef}
      style={{ display: "none" }}
      onChange={handleImportAll}
    />
  </div>
</div>

      </div>

            {/* TOP SEARCH BAR */}
      <div className="top-bar">
        {/* Mode selector button */}
        <div className="search-mode-wrapper">
          <button
            type="button"
            className="search-mode-button"
            onClick={() => setIsSearchModeMenuOpen((open) => !open)}
          >
            {searchMode === "member" ? "Member tires" : "Live inventory"} ▾
          </button>

          {isSearchModeMenuOpen && (
            <div className="search-mode-menu">
              <button
                type="button"
                className={
                  "search-mode-option" +
                  (searchMode === "member" ? " active" : "")
                }
                onClick={() => {
                  setSearchMode("member");
                  setIsSearchModeMenuOpen(false);
                  setSearchMessage("");
                }}
              >
                Member tires
              </button>
              
              <button
                type="button"
                className={
                  "search-mode-option" +
                  (searchMode === "live" ? " active" : "")
                }
                onClick={() => {
                  setSearchMode("live");
                  setIsSearchModeMenuOpen(false);
                  setSearchMessage("");
                }}
              >
                Live inventory
              </button>
              
            </div>
          )}
        </div>

        {searchMode === "member" ? (
          <>
            <input
              className="search-bar"
              placeholder="Search member, membership #, or section ID"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleSearch();
              }}
            />
            <button className="btn" onClick={handleSearch}>
              Search
            </button>
          </>
        ) : (
          <>
            <div className="live-search-fields">
              <input
                className="search-bar live-search-input"
                placeholder="Tire size (e.g., 225/65R17)"
                value={liveSearchSize}
                onChange={(e) => setLiveSearchSize(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleLiveSearch();
                }}
              />
              <input
                className="search-bar live-search-input"
                placeholder="Brand (optional)"
                value={liveSearchBrand}
                onChange={(e) => setLiveSearchBrand(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleLiveSearch();
                }}
              />
              <input
                className="search-bar live-search-input"
                placeholder="Specific tire (optional)"
                value={liveSearchType}
                onChange={(e) => setLiveSearchType(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleLiveSearch();
                }}
              />
            </div>
            <button className="btn" onClick={handleLiveSearch}>
              Search live inventory
            </button>
          </>
        )}
<button
  type="button"
  className="btn clear-btn"
  onClick={clearAllSearch}
>
  Clear search
</button>

        <div className="search-legend">
  <span className="legend-item">
    <span className="legend-box legend-selected" /> Selected stack
  </span>
  <span className="legend-item">
    <span className="legend-box legend-search" /> Search match
  </span>
  <span className="legend-item">
    <span className="legend-box legend-live" /> Live inventory
  </span>
  <span className="legend-item">
    <span className="legend-box legend-member" /> Member tires
  </span>
</div>

      </div>


      {searchMessage && (
        <div
          className={
            "search-message" +
            (searchMessage.startsWith("No tires")
              ? " search-message-error"
              : "")
          }
        >
          {searchMessage}
        </div>
      )}

      {/* MAIN LAYOUT */}
      <div className="map-and-panel">
        {/* LEFT: floor plan + connex under it */}
        <div className="map-with-connex">
          <div className="map-wrapper">
            <div className="map">
              {renderGroup(
                "left-wall",
                "Left Wall Stacks (S3)",
                "left-wall"
              )}
              {renderGroup("back-rack", "Back Wall Rack (R3)", "back-rack")}
              {renderGroup(
                "right-upper",
                "Right Upper Rack (R2)",
                "right-upper"
              )}
              {renderGroup(
                "right-lower",
                "Right Lower Rack (R1)",
                "right-lower"
              )}
              {renderGroup(
                "islands-back",
                "Interior Row 2 (S2)",
                "islands-back"
              )}
              {renderGroup(
                "islands-front",
                "Interior Row 1 (S1)",
                "islands-front"
              )}
            </div>

            {/* Floating help button + panel */}
            <button
              type="button"
              className="help-fab"
              onClick={() => setIsHelpOpen((open) => !open)}
            >
              ?
            </button>

            {isHelpOpen && (
              <div className="help-panel">
                <div className="help-panel-header">
                  <span>Help & Legend</span>
                  <button
                    type="button"
                    className="help-close-btn"
                    onClick={() => setIsHelpOpen(false)}
                  >
                    ×
                  </button>
                </div>

                    <div className="help-panel-section">
      <h4>How to find tires</h4>
      <ul>
        <li>
          Use the search bar to find{" "}
          <strong>member name</strong>, <strong>membership #</strong>, or{" "}
          <strong>section ID</strong> (R2-Mid, S1L, C2, etc.).
        </li>
        <li>
          Use the <strong>search mode</strong> control next to the search bar
          to switch between <strong>Member tires</strong> and{" "}
          <strong>Live inventory</strong>.
        </li>
        <li>
          In <strong>Member tires</strong> mode, searching a member with tires
          in more than one spot – press <strong>Enter again</strong> to cycle
          through their locations.
        </li>
        <li>
          In <strong>Live inventory</strong> mode, use{" "}
          <strong>tire size</strong>, optional <strong>brand</strong>, and
          optional <strong>specific tire</strong> to find all matching live
          stacks.
        </li>
        <li>
          Searches ignore extra spaces and letter case (e.g.{" "}
          <code>225 / 65 r17</code> matches <code>225/65R17</code>).
        </li>
        <li>
          The <strong>Clear search</strong> button clears all search fields and
          removes highlights.
        </li>
      </ul>
    </div>

    <div className="help-panel-section">
      <h4>Map legend</h4>
      <ul>
        <li>
          <strong>Yellow glow</strong> – section you have selected.
        </li>
        <li>
          <strong>Blue outline</strong> – stack you clicked / are editing.
        </li>
        <li>
          <strong>Red outline</strong> – stack that matches the current search.
        </li>
        <li>
          <strong>Green fill</strong> – stack is set to <em>Live inventory</em>
          .
        </li>
        <li>
          <strong>Pink fill</strong> – stack holds{" "}
          <em>member storage tires</em>.
        </li>
        <li>
          <strong>White</strong> – stack is completely empty.
        </li>
        <li>
          <strong>Half/half shading</strong> (stacks of 8):
          <ul>
            <li>Bottom half = lower sub-stack.</li>
            <li>Top half = upper sub-stack.</li>
            <li>
              Each half can be empty, member (pink), or live (green). Mixed
              colors mean one half member and one half live.
            </li>
          </ul>
        </li>
      </ul>
    </div>

    <div className="help-panel-section">
      <h4>Stack behavior</h4>
      <ul>
        <li>
          Stacks with <strong>8 tires</strong> are split into{" "}
          <strong>Upper</strong> and <strong>Lower</strong> halves.
        </li>
        <li>
          Use the <strong>Upper / Lower</strong> toggle in the right panel to
          choose which half you&apos;re editing.
        </li>
        <li>
          Each half can be independently set to{" "}
          <strong>Member storage</strong> or <strong>Live inventory</strong>.
        </li>
        <li>
          The <strong>Mode</strong> pill in the right panel switches a stack
          between Member storage and Live inventory.
        </li>
      </ul>
    </div>

    <div className="help-panel-section">
      <h4>Shortcuts</h4>
      <ul>
        <li>
          <strong>Arrow keys</strong> – move between stacks inside the current
          section.
        </li>
        <li>
          <strong>Click a colored block</strong> – select a section.
        </li>
        <li>
          <strong>Click a small box</strong> – select an exact stack.
        </li>
        <li>
          <strong>Numpad +</strong> – repeat the last search and cycle through
          matches.
        </li>
        <li>
          <strong>Numpad 7</strong> – copy current stack.
        </li>
        <li>
          <strong>Numpad 9</strong> – paste to current stack.
        </li>
        <li>
          <strong>Numpad 1</strong> – clear current stack (member picked up
          tires).
        </li>
        <li>
          <strong>Numpad 5</strong> – toggle between Member storage and Live
          inventory for the selected stack.
        </li>
        <li>
          <strong>Numpad 8</strong> – focus the <strong>Upper</strong> half of
          an 8-tire stack.
        </li>
        <li>
          <strong>Numpad 2</strong> – focus the <strong>Lower</strong> half of
          an 8-tire stack.
        </li>
      </ul>
    </div>

              </div>
            )}
          </div>

          {renderConnexRow()}
        </div>

        {/* RIGHT: details */}
        <div className="side-panel">{renderDetailsPanel()}</div>
      </div>
      {/* --- CAMERA SCANNER OVERLAY (appears on phone/tablet) --- */}
{isScanOpen && (
  <CameraScanner
    onResult={(parsed) => {
      // later: decode barcode and autofill form fields
      if (parsed?.size) handleFormChange("tireSize", parsed.size);
      if (parsed?.brand) handleFormChange("tireBrand", parsed.brand);
      if (parsed?.type) handleFormChange("tireType", parsed.type);
      setIsScanOpen(false);
    }}
    onClose={() => setIsScanOpen(false)}
  />
)}
    </div>
  );
}


export default App;
[]