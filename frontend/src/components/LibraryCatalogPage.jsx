import SiteLayout from "./SiteLayout";
import LibraryPage from "./LibraryPage";

export default function LibraryCatalogPage({ content }) {
  document.title = "University Library - Coding University";
  return (
    <SiteLayout data={content}>
      <div className="wrap"><LibraryPage showEntryIntro /></div>
    </SiteLayout>
  );
}
