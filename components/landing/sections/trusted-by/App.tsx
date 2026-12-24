import Image from "next/image";

const SCHOOLS = [
  { name: "Lehigh University", src: "/landing/schools/lehigh.png", width: 443, height: 96 },
  { name: "Rutgers University", src: "/landing/schools/rutgers.png", width: 274, height: 96 },
  { name: "Binghamton University", src: "/landing/schools/binghamton.png", width: 291, height: 96 },
  { name: "Fordham University", src: "/landing/schools/fordham.png", width: 484, height: 96 },
  { name: "The Ohio State University", src: "/landing/schools/ohio-state.png", width: 670, height: 96 },
  { name: "Marist University", src: "/landing/schools/marist.png", width: 373, height: 96 },
];

const REPEATS = 4;

function MarqueeHalf({ hidden }: { hidden?: boolean }) {
  return (
    <div className="trusted-by-half" aria-hidden={hidden || undefined}>
      {Array.from({ length: REPEATS }, (_, index) => (
        <ul
          key={index}
          className="trusted-by-group"
          aria-hidden={index > 0 ? true : undefined}
        >
          {SCHOOLS.map((school) => (
            <li key={school.name} className="trusted-by-logo">
              <Image
                src={school.src}
                alt={index === 0 ? school.name : ""}
                width={school.width}
                height={school.height}
                className="trusted-by-logo-image"
              />
            </li>
          ))}
        </ul>
      ))}
    </div>
  );
}

export default function TrustedBy() {
  return (
    <section className="trusted-by" aria-labelledby="trusted-by-label">
      <div className="trusted-by-inner">
        <p className="trusted-by-label" id="trusted-by-label">
          Trusted by students at
        </p>
        <div className="trusted-by-marquee">
          <div className="trusted-by-track">
            <MarqueeHalf />
            <MarqueeHalf hidden />
          </div>
        </div>
      </div>
    </section>
  );
}
