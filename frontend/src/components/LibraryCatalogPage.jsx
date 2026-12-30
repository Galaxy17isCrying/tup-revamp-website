import SiteLayout from "./SiteLayout";
import LibraryPage from "./LibraryPage";
import RatingForm from "./RatingForm";

export default function LibraryCatalogPage({ content }) {
  document.title = "University Library - Coding University";
  return (
    <SiteLayout data={content}>
      <div className="wrap"><LibraryPage showEntryIntro /><RatingForm area="LIBRARY" name="the University Library" /></div>
    </SiteLayout>
  );
}
